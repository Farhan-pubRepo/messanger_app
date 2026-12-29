import { test } from "node:test";
import assert from "node:assert/strict";
import { sendDueReminders } from "../services/reminder.scheduler.js";

const NOW = new Date("2026-12-21T20:00:00Z");

// Minimal in-memory stand-in for the Reminder model's atomic claim.
const fakeReminders = (docs) => ({
	docs,
	async findOneAndUpdate(filter, update) {
		const due = docs
			.filter((d) => d.sentAt === null && d.remindAt <= filter.remindAt.$lte)
			.sort((a, b) => a.remindAt - b.remindAt)[0];
		if (!due) return null;
		Object.assign(due, update.$set);
		return due;
	},
	async updateOne(filter, update) {
		Object.assign(docs.find((d) => d._id === filter._id), update.$set);
	},
});

const reminder = (id, minutesAgo) => ({
	_id: id,
	conversationId: "conv1",
	userId: "human",
	aiUserId: "aria",
	text: `task ${id}`,
	remindAt: new Date(NOW.getTime() - minutesAgo * 60000),
	sentAt: null,
});

const Conversation = { findById: async (id) => ({ _id: id, messages: [] }) };

test("sends due reminders oldest first and leaves future ones", async () => {
	const Reminder = fakeReminders([reminder("b", 1), reminder("a", 5), reminder("future", -10)]);
	const delivered = [];
	const deliver = async (args) => delivered.push(args);

	const sent = await sendDueReminders({ Reminder, Conversation, deliver, now: () => NOW });

	assert.equal(sent, 2);
	assert.deepEqual(delivered.map((d) => d.text), ["⏰ Reminder: task a", "⏰ Reminder: task b"]);
	assert.equal(delivered[0].humanId, "human");
	assert.equal(Reminder.docs.find((d) => d._id === "future").sentAt, null);
});

test("a reminder is never sent twice", async () => {
	const Reminder = fakeReminders([reminder("a", 1)]);
	let count = 0;
	const deliver = async () => count++;
	await sendDueReminders({ Reminder, Conversation, deliver, now: () => NOW });
	await sendDueReminders({ Reminder, Conversation, deliver, now: () => NOW });
	assert.equal(count, 1);
});

test("a failed delivery is released for the next tick", async () => {
	const Reminder = fakeReminders([reminder("a", 1)]);
	const failing = async () => {
		throw new Error("socket down");
	};
	assert.equal(await sendDueReminders({ Reminder, Conversation, deliver: failing, now: () => NOW }), 0);
	assert.equal(Reminder.docs[0].sentAt, null);

	let count = 0;
	await sendDueReminders({ Reminder, Conversation, deliver: async () => count++, now: () => NOW });
	assert.equal(count, 1);
});
