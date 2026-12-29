import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createDraftStream } from "../services/aiReplies.js";
import { startApp, startFakeOllama, waitFor } from "./helpers/testApp.js";

let app;
let aria;
let ollama;
let onChat; // set per test: how the model answers

before(async () => {
	ollama = await startFakeOllama((body, send) => onChat(body, send));
	app = await startApp(ollama.env);
	aria = await app.createUser("aria", { isAI: true });
});
after(async () => {
	await app.stop();
	await ollama.stop();
});

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const say = (user, message) => app.post(`/api/messages/send/${aria.id}`, { as: user, body: { message } });
const userTurns = (body) => body.messages.filter((m) => m.role === "user").map((m) => m.content);

test("Aria marks the message seen, types, streams, then sends the finished reply", async () => {
	onChat = async (body, send) => {
		for (const piece of ["Hey ", "there, ", "friend"]) {
			send({ role: "assistant", content: piece });
			await pause(100);
		}
	};
	const user = await app.createUser("streamer");
	const socket = await app.openSocket(user);

	const sent = await say(user, "hi aria");
	assert.equal(sent.status, 201);
	await waitFor(() => socket.named("typing").at(-1)?.isTyping === false, "Aria to finish");

	const drafts = socket.named("aiDraft").map((d) => d.text);
	assert.ok(drafts.length >= 2, `expected several drafts, got ${JSON.stringify(drafts)}`);
	assert.ok(drafts.every((text) => "Hey there, friend".startsWith(text)));

	const replies = socket.named("newMessage").filter((m) => m.senderId === aria.id);
	assert.deepEqual(replies.map((m) => m.message), ["Hey there, friend"]);

	const order = socket.events.map((e) => e.name);
	assert.ok(order.indexOf("messagesRead") < order.indexOf("aiDraft"));
	assert.ok(order.indexOf("typing") < order.indexOf("aiDraft"));
	assert.ok(order.lastIndexOf("aiDraft") < order.lastIndexOf("newMessage"));
});

test("messages sent while Aria is busy get one combined answer", async () => {
	let release;
	const firstReply = new Promise((resolve) => (release = resolve));
	let running = 0;
	let mostAtOnce = 0;
	const seen = [];
	onChat = async (body, send) => {
		mostAtOnce = Math.max(mostAtOnce, ++running);
		seen.push(body.messages);
		if (seen.length === 1) await firstReply;
		send({ role: "assistant", content: `answer ${seen.length}` });
		running--;
	};
	const user = await app.createUser("impatient");
	const socket = await app.openSocket(user);

	await say(user, "first");
	await waitFor(() => seen.length === 1, "the first model call");
	await say(user, "second");
	await say(user, "third");
	release();

	const replies = () => socket.named("newMessage").filter((m) => m.senderId === aria.id);
	await waitFor(() => replies().length === 2, "both answers");
	await pause(200);

	assert.equal(replies().length, 2);
	assert.equal(mostAtOnce, 1);
	// Her first answer was saved after "second" and "third" arrived. The model
	// still has to see those two last, as the turn it is answering.
	assert.deepEqual(
		seen[1].slice(1).map((m) => [m.role, m.content]),
		[["user", "first"], ["assistant", "answer 1"], ["user", "second"], ["user", "third"]]
	);
});

test("each person's conversation with Aria stays separate", async () => {
	const seen = [];
	onChat = async (body, send) => {
		seen.push(userTurns(body));
		send({ role: "assistant", content: `you said ${userTurns(body).at(-1)}` });
	};
	const [ann, bob] = [await app.createUser("ann"), await app.createUser("bob")];
	const [annSocket, bobSocket] = [await app.openSocket(ann), await app.openSocket(bob)];
	await Promise.all([say(ann, "ann secret"), say(bob, "bob secret")]);

	const reply = (socket) => socket.named("newMessage").find((m) => m.senderId === aria.id)?.message;
	await waitFor(() => reply(annSocket) && reply(bobSocket), "both replies");
	assert.equal(reply(annSocket), "you said ann secret");
	assert.equal(reply(bobSocket), "you said bob secret");
	assert.ok(seen.every((turns) => turns.length === 1));
});

test("a tool call mid-reply searches this conversation and clears the draft", async () => {
	let round = 0;
	let toolResult;
	onChat = async (body, send) => {
		if (++round === 1) return send({ role: "assistant", content: "Nice, noted." });
		if (round === 2) {
			send({ role: "assistant", content: "Let me look" });
			await pause(100);
			return send({
				role: "assistant",
				content: "",
				tool_calls: [{ function: { name: "search_past_messages", arguments: { query: "marbles" } } }],
			});
		}
		toolResult = JSON.parse(body.messages.at(-1).content);
		await pause(100); // a real model takes a moment to read the result
		send({ role: "assistant", content: "Your cat is Marbles!" });
	};
	const user = await app.createUser("catperson");
	const socket = await app.openSocket(user);
	const replies = () => socket.named("newMessage").filter((m) => m.senderId === aria.id);

	await say(user, "my cat is called Marbles");
	await waitFor(() => replies().length === 1, "the first reply");
	await say(user, "what's my cat called?");
	await waitFor(() => replies().length === 2, "the second reply");

	assert.equal(toolResult.count, 1);
	assert.equal(toolResult.messages[0].text, "my cat is called Marbles");
	assert.equal(replies()[1].message, "Your cat is Marbles!");
	const drafts = socket.named("aiDraft").map((d) => d.text);
	assert.ok(drafts.indexOf("") > drafts.indexOf("Let me look"));
});

test("a model crash becomes a chat message, and the next message still works", async () => {
	const user = await app.createUser("unlucky");
	const socket = await app.openSocket(user);
	const replies = () => socket.named("newMessage").filter((m) => m.senderId === aria.id);

	onChat = async (body, send) => {
		send({ role: "assistant", content: "I was about to" });
		await pause(20);
		throw new Error("model crashed");
	};
	await say(user, "hello?");
	await waitFor(() => replies().length === 1, "the apology");
	assert.match(replies()[0].message, /went wrong/);
	await waitFor(() => socket.named("typing").at(-1)?.isTyping === false, "typing to stop");

	onChat = async (body, send) => send({ role: "assistant", content: "back now" });
	await say(user, "still there?");
	await waitFor(() => replies().length === 2, "a normal reply");
	assert.equal(replies()[1].message, "back now");
});

test("drafts are throttled but always end on the latest text", async () => {
	const sent = [];
	const draft = createDraftStream((text) => sent.push(text), 20);
	for (let i = 1; i <= 500; i++) draft.update("x".repeat(i));
	await pause(60);
	assert.deepEqual(sent.map((t) => t.length), [500]);

	draft.update("never sent");
	draft.stop();
	await pause(40);
	assert.equal(sent.length, 1);
});
