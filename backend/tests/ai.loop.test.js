import { test } from "node:test";
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import {
	MAX_TOOL_ROUNDS,
	runAnthropicLoop,
	runOllamaLoop,
	toHistory,
	unavailableReason,
} from "../services/ai.service.js";

const history = [{ role: "user", content: "remind me to stretch in 10 minutes" }];

/**
 * The real SDK with only the network replaced, so the tests cover how it
 * assembles a stream. Each reply is {stop_reason, content}, sent as events.
 */
const fakeClient = (replies) => {
	const requests = [];
	const client = new Anthropic({
		apiKey: "test",
		maxRetries: 0,
		fetch: async (url, init) => {
			requests.push(JSON.parse(init.body));
			return new Response(toEvents(replies.shift()), {
				headers: { "content-type": "text/event-stream" },
			});
		},
	});
	return { client, requests };
};

const toEvents = ({ stop_reason, content }) => {
	const events = [
		{
			type: "message_start",
			message: {
				id: "msg_1", type: "message", role: "assistant", model: "test-model",
				content: [], stop_reason: null, stop_sequence: null,
				usage: { input_tokens: 1, output_tokens: 1 },
			},
		},
	];
	content.forEach((block, index) => {
		const start = { type: "content_block_start", index };
		const delta = (value) => events.push({ type: "content_block_delta", index, delta: value });
		if (block.type === "text") {
			events.push({ ...start, content_block: { type: "text", text: "" } });
			for (const word of block.text.match(/\s*\S+(\s+(?=\S))?/g) ?? []) delta({ type: "text_delta", text: word });
		} else if (block.type === "tool_use") {
			events.push({ ...start, content_block: { ...block, input: {} } });
			delta({ type: "input_json_delta", partial_json: JSON.stringify(block.input) });
		} else {
			events.push({ ...start, content_block: { type: "thinking", thinking: "", signature: "" } });
			delta({ type: "signature_delta", signature: block.signature });
		}
		events.push({ type: "content_block_stop", index });
	});
	events.push(
		{ type: "message_delta", delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 5 } },
		{ type: "message_stop" }
	);
	return events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
};

const text = (value) => ({ type: "text", text: value });

test("anthropic loop runs a tool and returns the follow-up text", async () => {
	const { client, requests } = fakeClient([
		{
			stop_reason: "tool_use",
			content: [
				{ type: "thinking", signature: "sig" },
				{ type: "tool_use", id: "tu_1", name: "set_reminder", input: { text: "stretch", delay_minutes: 10 } },
			],
		},
		{ stop_reason: "end_turn", content: [text("Done, I'll ping you at 12:10.")] },
	]);
	const executed = [];
	const executeTool = async (name, input) => {
		executed.push([name, input]);
		return '{"ok":true}';
	};

	const reply = await runAnthropicLoop({ history, executeTool, client, model: "test-model" });

	assert.equal(reply, "Done, I'll ping you at 12:10.");
	assert.deepEqual(executed, [["set_reminder", { text: "stretch", delay_minutes: 10 }]]);

	const second = requests[1].messages;
	assert.equal(second.length, 3);
	// The whole assistant turn, thinking block included, goes back unchanged.
	assert.equal(second[1].role, "assistant");
	assert.deepEqual(second[1].content[0], { type: "thinking", thinking: "", signature: "sig" });
	assert.deepEqual(second[2], {
		role: "user",
		content: [{ type: "tool_result", tool_use_id: "tu_1", content: '{"ok":true}' }],
	});
	assert.equal(requests[0].tools.length, 3);
	assert.equal(requests[0].stream, true);
});

test("anthropic loop reports text as it grows and clears it before a tool runs", async () => {
	const { client } = fakeClient([
		{
			stop_reason: "tool_use",
			content: [text("One sec"), { type: "tool_use", id: "a", name: "get_current_time", input: {} }],
		},
		{ stop_reason: "end_turn", content: [text("It is noon."), text(" Lunch?")] },
	]);
	const seen = [];
	const reply = await runAnthropicLoop({
		history,
		executeTool: async () => "{}",
		client,
		onText: (t) => seen.push(t),
	});
	assert.equal(reply, "It is noon. Lunch?");
	assert.deepEqual(seen, ["One ", "One sec", "", "It ", "It is ", "It is noon.", "It is noon. Lunch?"]);
});

test("anthropic loop sends parallel tool results in one user turn", async () => {
	const { client, requests } = fakeClient([
		{
			stop_reason: "tool_use",
			content: [
				{ type: "tool_use", id: "a", name: "get_current_time", input: {} },
				{ type: "tool_use", id: "b", name: "search_past_messages", input: { query: "gym" } },
			],
		},
		{ stop_reason: "end_turn", content: [text("ok")] },
	]);
	await runAnthropicLoop({ history, executeTool: async (n) => n, client });
	const turn = requests[1].messages[2];
	assert.deepEqual(turn.content.map((b) => b.tool_use_id), ["a", "b"]);
});

test("anthropic loop swaps a refused partial reply for a polite one", async () => {
	const { client } = fakeClient([{ stop_reason: "refusal", content: [text("Well, first you")] }]);
	const reply = await runAnthropicLoop({ history, executeTool: async () => "", client });
	assert.match(reply, /rather not/);
});

test("anthropic loop stops calling tools on the last round", async () => {
	const toolTurn = () => ({
		stop_reason: "tool_use",
		content: [{ type: "tool_use", id: "x", name: "get_current_time", input: {} }],
	});
	const replies = Array.from({ length: MAX_TOOL_ROUNDS - 1 }, toolTurn);
	replies.push({ stop_reason: "end_turn", content: [text("finally")] });
	const { client, requests } = fakeClient(replies);

	const reply = await runAnthropicLoop({ history, executeTool: async () => "{}", client });

	assert.equal(reply, "finally");
	assert.equal(requests.length, MAX_TOOL_ROUNDS);
	assert.equal(requests.at(-2).tool_choice, undefined);
	assert.deepEqual(requests.at(-1).tool_choice, { type: "none" });
});

/** Streams each reply as bytes, cut at awkward places on purpose. */
const fakeFetch = (replies, { chunkSize = 7 } = {}) => {
	const bodies = [];
	const fetchImpl = async (url, init) => {
		bodies.push(JSON.parse(init.body));
		const lines = replies.shift().map((line) => JSON.stringify(line)).join("\n") + "\n";
		const bytes = new TextEncoder().encode(lines);
		return new Response(
			new ReadableStream({
				start(controller) {
					for (let i = 0; i < bytes.length; i += chunkSize) {
						controller.enqueue(bytes.slice(i, i + chunkSize));
					}
					controller.close();
				},
			})
		);
	};
	return { fetchImpl, bodies };
};

const says = (...pieces) => [
	...pieces.map((content) => ({ message: { role: "assistant", content }, done: false })),
	{ message: { role: "assistant", content: "" }, done: true },
];
const calls = (name, args) => [
	{ message: { role: "assistant", content: "", tool_calls: [{ function: { name, arguments: args } }] }, done: false },
	{ message: { role: "assistant", content: "" }, done: true },
];

test("ollama loop runs tool calls, including string arguments", async () => {
	const { fetchImpl, bodies } = fakeFetch([
		calls("set_reminder", '{"text":"stretch","delay_minutes":10}'),
		says("  Set for 10 ", "minutes from now.  "),
	]);
	const executed = [];
	const reply = await runOllamaLoop({
		history,
		fetchImpl,
		executeTool: async (name, args) => {
			executed.push([name, args]);
			return '{"ok":true}';
		},
	});

	assert.equal(reply, "Set for 10 minutes from now.");
	assert.deepEqual(executed, [["set_reminder", { text: "stretch", delay_minutes: 10 }]]);
	assert.equal(bodies[0].messages[0].role, "system");
	assert.equal(bodies[0].tools.length, 3);
	assert.deepEqual(bodies[1].messages.at(-1), {
		role: "tool",
		tool_name: "set_reminder",
		content: '{"ok":true}',
	});
});

test("ollama stream survives chunks that split lines and emoji", async () => {
	for (const chunkSize of [1, 2, 3, 1000]) {
		const { fetchImpl } = fakeFetch([says("héllo ", "👋🏽 ", "friend")], { chunkSize });
		const seen = [];
		const reply = await runOllamaLoop({
			history,
			fetchImpl,
			executeTool: async () => "",
			onText: (t) => seen.push(t),
		});
		assert.equal(reply, "héllo 👋🏽 friend");
		assert.deepEqual(seen, ["héllo ", "héllo 👋🏽 ", "héllo 👋🏽 friend"]);
	}
});

test("ollama loop drops tools on the last round", async () => {
	const replies = Array.from({ length: MAX_TOOL_ROUNDS - 1 }, () => calls("get_current_time", {}));
	replies.push(says("done"));
	const { fetchImpl, bodies } = fakeFetch(replies);

	const reply = await runOllamaLoop({ history, fetchImpl, executeTool: async () => "{}" });

	assert.equal(reply, "done");
	assert.ok(bodies.at(-2).tools);
	assert.equal(bodies.at(-1).tools, undefined);
});

test("ollama loop surfaces HTTP errors, mid-stream errors, cut-offs and stalls", async () => {
	const run = (options) => runOllamaLoop({ history, executeTool: async () => "", ...options });

	await assert.rejects(run({ fetchImpl: async () => new Response("", { status: 404 }) }), /Ollama returned 404/);
	await assert.rejects(run(fakeFetch([[says("hi")[0], { error: "out of memory" }]])), /out of memory/);
	await assert.rejects(run(fakeFetch([[says("half a sen")[0]]])), /cut off/);

	// Never answers, but gives up when told to, like a real fetch.
	const stalled = (url, { signal }) =>
		new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
	await assert.rejects(run({ fetchImpl: stalled, idleMs: 30 }), /stopped responding/);
});

test("history starts with the user and ends with what still needs an answer", () => {
	const row = (_id, senderId, message) => ({ _id, senderId, message });
	const messages = [
		row("1", "aria", "⏰ Reminder: stretch"),
		row("2", "me", "thanks"),
		row("3", "me", "one more thing"),
		row("4", "aria", "anytime"), // written before she saw message 3
	];
	assert.deepEqual(
		toHistory(messages, { aiUserId: "aria", unanswered: ["3"] }).map((t) => `${t.role}: ${t.content}`),
		["user: thanks", "assistant: anytime", "user: one more thing"]
	);
	assert.deepEqual(toHistory([messages[0]], { aiUserId: "aria" }), []);
});

test("the unavailable message names the fix in development only", async (t) => {
	const original = { ...process.env };
	t.after(() => (process.env = original));
	const tags = (...names) => async () => Response.json({ models: names.map((name) => ({ name })) });

	Object.assign(process.env, { AI_PROVIDER: "ollama", OLLAMA_MODEL: "llama3.1", NODE_ENV: "development" });
	assert.equal(await unavailableReason({ fetchImpl: tags("llama3.1:latest") }), null);
	assert.match(await unavailableReason({ fetchImpl: tags("other:1b") }), /ollama pull llama3\.1/);
	const refused = async () => {
		throw new Error("ECONNREFUSED");
	};
	assert.match(await unavailableReason({ fetchImpl: refused }), /ollama serve/);

	process.env.NODE_ENV = "production";
	const publicMessage = await unavailableReason({ fetchImpl: refused });
	assert.doesNotMatch(publicMessage, /ollama|terminal|\.env/);

	Object.assign(process.env, { AI_PROVIDER: "anthropic", NODE_ENV: "development" });
	delete process.env.ANTHROPIC_API_KEY;
	assert.match(await unavailableReason(), /ANTHROPIC_API_KEY/);
});
