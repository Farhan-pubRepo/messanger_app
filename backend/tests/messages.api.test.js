import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { startApp } from "./helpers/testApp.js";

let app;
before(async () => (app = await startApp()));
after(() => app.stop());

const send = (from, to, message) => app.post(`/api/messages/send/${to.id}`, { as: from, body: { message } });

test("history comes back in pages, oldest first, with nothing repeated or skipped", async () => {
	const [ann, ben] = [await app.createUser("ann"), await app.createUser("ben")];
	for (let i = 1; i <= 35; i++) await send(i % 2 ? ann : ben, i % 2 ? ben : ann, `m${i}`);

	const first = (await app.get(`/api/messages/${ben.id}`, { as: ann })).body;
	assert.equal(first.messages.length, 30);
	assert.equal(first.hasMore, true);
	assert.equal(first.messages.at(-1).message, "m35");

	// Someone writes while the reader is scrolling back.
	await send(ben, ann, "m36");

	const before = first.messages[0]._id;
	const second = (await app.get(`/api/messages/${ben.id}?before=${before}`, { as: ann })).body;
	assert.equal(second.hasMore, false);
	assert.deepEqual(
		[...second.messages, ...first.messages].map((m) => m.message),
		Array.from({ length: 35 }, (_, i) => `m${i + 1}`)
	);
});

test("only the two people in a conversation can read it", async () => {
	const [cat, dan, eve] = [await app.createUser("cat"), await app.createUser("dan"), await app.createUser("eve")];
	await send(cat, dan, "just between us");
	assert.equal((await app.get(`/api/messages/${cat.id}`, { as: dan })).body.messages.length, 1);
	assert.equal((await app.get(`/api/messages/${cat.id}`, { as: eve })).body.messages.length, 0);
	assert.equal((await app.get(`/api/messages/${dan.id}`, { as: eve })).body.messages.length, 0);
});

test("first messages sent at the same moment share one conversation", async () => {
	const { default: Conversation } = await import("../models/conversation.model.js");
	const [fay, gus] = [await app.createUser("fay"), await app.createUser("gus")];
	const results = await Promise.all(
		Array.from({ length: 10 }, (_, i) => send(i % 2 ? fay : gus, i % 2 ? gus : fay, `hi ${i}`))
	);
	assert.ok(results.every((r) => r.status === 201));
	assert.equal(await Conversation.countDocuments({ participants: fay.id }), 1);
	assert.equal((await app.get(`/api/messages/${gus.id}`, { as: fay })).body.messages.length, 10);
});

test("bad messages are refused with a reason", async () => {
	const [hal, ivy] = [await app.createUser("hal"), await app.createUser("ivy")];
	const status = async (id, message) =>
		(await app.post(`/api/messages/send/${id}`, { as: hal, body: { message } })).status;
	assert.equal(await status(ivy.id, "   "), 400);
	assert.equal(await status(ivy.id, undefined), 400);
	assert.equal(await status(ivy.id, { $gt: "" }), 400);
	assert.equal(await status(ivy.id, "x".repeat(2001)), 400);
	assert.equal(await status(ivy.id, "x".repeat(2000)), 201);
	assert.equal(await status("not-an-id", "hi"), 400);
	assert.equal(await status("a".repeat(24), "hi"), 404);
	assert.equal(await status(hal.id, "hi me"), 400);
	assert.equal((await app.get(`/api/messages/${ivy.id}?before=junk`, { as: hal })).status, 400);
});

test("the sidebar shows the last message and unread count until the thread is read", async () => {
	const [jan, kim, lou] = [await app.createUser("jan"), await app.createUser("kim"), await app.createUser("lou")];
	await send(kim, jan, "one");
	await send(kim, jan, "two");
	await send(jan, lou, "hey lou");

	const row = async (viewer, name) =>
		(await app.get("/api/users", { as: viewer })).body.find((u) => u.username === name);

	assert.equal((await row(jan, "kim")).unreadCount, 2);
	assert.equal((await row(jan, "kim")).lastMessage.message, "two");
	assert.equal((await row(jan, "lou")).unreadCount, 0); // my own message isn't unread to me
	assert.equal((await row(lou, "kim")).lastMessage, null);
	assert.equal((await row(jan, "kim")).password, undefined);

	const read = await app.post(`/api/messages/read/${kim.id}`, { as: jan });
	assert.deepEqual(read.body, { updated: 2 });
	assert.equal((await row(jan, "kim")).unreadCount, 0);
	assert.equal((await row(lou, "jan")).unreadCount, 1); // someone else's unread is untouched
});

test("one account can only send so many messages a minute", async () => {
	const [mia, ned, oz] = [await app.createUser("mia"), await app.createUser("ned"), await app.createUser("oz")];
	const results = await Promise.all(Array.from({ length: 45 }, (_, i) => send(mia, ned, `spam ${i}`)));
	assert.equal(results.filter((r) => r.status === 201).length, 40);
	const blocked = results.find((r) => r.status === 429);
	assert.ok(Number(blocked.headers.get("retry-after")) > 0);
	assert.equal((await send(oz, ned, "hi")).status, 201); // other people aren't affected
});
