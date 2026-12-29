import { test } from "node:test";
import assert from "node:assert/strict";
import { createToolExecutor, toAnthropicTools, toOllamaTools } from "../services/ai.tools.js";

const NOW = new Date("2026-12-21T20:00:00Z");
const AI_ID = "aaaaaaaaaaaaaaaaaaaaaaaa";
const HUMAN_ID = "bbbbbbbbbbbbbbbbbbbbbbbb";

const fakeMessageModel = (rows) => {
	const calls = [];
	return {
		calls,
		find(query) {
			calls.push(query);
			return { sort: () => ({ limit: () => ({ lean: async () => rows }) }) };
		},
	};
};

const fakeReminderModel = () => {
	const created = [];
	return {
		created,
		async create(doc) {
			created.push(doc);
			return { _id: "rem1", ...doc };
		},
	};
};

const setup = ({ rows = [] } = {}) => {
	const Message = fakeMessageModel(rows);
	const Reminder = fakeReminderModel();
	const ctx = { conversation: { _id: "conv1", messages: ["m1", "m2"] }, aiUserId: AI_ID, humanId: HUMAN_ID };
	const run = createToolExecutor(ctx, { Message, Reminder, now: () => NOW });
	return { run, Message, Reminder };
};

const call = async (run, name, input) => JSON.parse(await run(name, input));

test("both provider formats expose the same three tools", () => {
	const anthropic = toAnthropicTools().map((t) => t.name);
	const ollama = toOllamaTools().map((t) => t.function.name);
	assert.deepEqual(anthropic, ["get_current_time", "search_past_messages", "set_reminder"]);
	assert.deepEqual(ollama, anthropic);
	assert.ok(toAnthropicTools().every((t) => t.input_schema.type === "object"));
});

test("get_current_time reports the app time zone", async () => {
	const { run } = setup();
	const out = await call(run, "get_current_time", {});
	assert.equal(out.iso_utc, NOW.toISOString());
	assert.equal(out.time_zone, "America/Los_Angeles");
	assert.match(out.now, /December 21, 2026/);
});

test("search_past_messages scopes to the conversation and escapes regex", async () => {
	const rows = [
		{ senderId: HUMAN_ID, createdAt: NOW, message: "my interview is (friday)" },
		{ senderId: AI_ID, createdAt: NOW, message: "good luck at the interview" },
	];
	const { run, Message } = setup({ rows });
	const out = await call(run, "search_past_messages", { query: "(friday)" });

	assert.deepEqual(Message.calls[0]._id, { $in: ["m1", "m2"] });
	assert.equal(Message.calls[0].message.$regex, "\\(friday\\)");
	assert.equal(Message.calls[0].message.$options, "i");
	assert.equal(out.count, 2);
	assert.deepEqual(out.messages.map((m) => m.from), ["user", "you (Aria)"]);
});

test("search_past_messages rejects an empty query", async () => {
	const { run } = setup();
	const out = await call(run, "search_past_messages", { query: "  " });
	assert.match(out.error, /non-empty/);
});

test("set_reminder with delay_minutes stores the right time", async () => {
	const { run, Reminder } = setup();
	const out = await call(run, "set_reminder", { text: "call mom", delay_minutes: 90 });

	assert.equal(out.ok, true);
	assert.equal(Reminder.created.length, 1);
	const saved = Reminder.created[0];
	assert.equal(saved.remindAt.toISOString(), "2026-12-21T21:30:00.000Z");
	assert.equal(saved.userId, HUMAN_ID);
	assert.equal(saved.conversationId, "conv1");
});

test("set_reminder with remind_at accepts an offset date-time", async () => {
	const { run, Reminder } = setup();
	const out = await call(run, "set_reminder", { text: "gym", remind_at: "2026-12-22T07:00:00-08:00" });
	assert.equal(out.ok, true);
	assert.equal(Reminder.created[0].remindAt.toISOString(), "2026-12-22T15:00:00.000Z");
});

test("set_reminder refuses past, invalid, missing and too-far times", async () => {
	const { run, Reminder } = setup();
	assert.match((await call(run, "set_reminder", { text: "x", delay_minutes: -5 })).error, /past/);
	assert.match((await call(run, "set_reminder", { text: "x", remind_at: "tomorrow" })).error, /not a valid/);
	assert.match((await call(run, "set_reminder", { text: "x" })).error, /either/);
	assert.match((await call(run, "set_reminder", { text: "", delay_minutes: 5 })).error, /non-empty/);
	assert.match((await call(run, "set_reminder", { text: "x", delay_minutes: 60 * 24 * 400 })).error, /one year/);
	assert.equal(Reminder.created.length, 0);
});

test("unknown tools and thrown errors come back as results, not exceptions", async () => {
	const ctx = { conversation: { _id: "c", messages: [] }, aiUserId: AI_ID, humanId: HUMAN_ID };
	const broken = {
		find() {
			throw new Error("db down");
		},
	};
	const run = createToolExecutor(ctx, { Message: broken, now: () => NOW });
	assert.match((await call(run, "delete_everything", {})).error, /unknown tool/);
	assert.match((await call(run, "search_past_messages", { query: "hi" })).error, /db down/);
});
