import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { startApp, startFakeOllama, waitFor } from "./helpers/testApp.js";

let app;
let ollama;

before(async () => {
	// Asked for a reminder, the model calls the tool, then confirms.
	ollama = await startFakeOllama(async (body, send) => {
		if (body.messages.at(-1).role === "tool") return send({ role: "assistant", content: "Will do!" });
		send({
			role: "assistant",
			content: "",
			tool_calls: [{ function: { name: "set_reminder", arguments: { text: "Stretch!", delay_minutes: 2 } } }],
		});
	});
	app = await startApp(ollama.env);
});
after(async () => {
	await app.stop();
	await ollama.stop();
});

test("a reminder set in chat arrives when it is due, and only then", async () => {
	const { sendDueReminders } = await import("../services/reminder.scheduler.js");
	const aria = await app.createUser("aria", { isAI: true });
	const user = await app.createUser("busy");
	const socket = await app.openSocket(user);
	const received = () => socket.named("newMessage").filter((m) => m.senderId === aria.id).map((m) => m.message);

	await app.post(`/api/messages/send/${aria.id}`, { as: user, body: { message: "remind me to stretch in 2 min" } });
	await waitFor(() => received().length === 1, "Aria's confirmation");

	assert.equal(await sendDueReminders(), 0); // not due yet
	const inThreeMinutes = () => new Date(Date.now() + 3 * 60 * 1000);
	// Two servers ticking at the same moment must not send it twice.
	const sent = await Promise.all([sendDueReminders({ now: inThreeMinutes }), sendDueReminders({ now: inThreeMinutes })]);
	assert.equal(sent[0] + sent[1], 1);

	await waitFor(() => received().length === 2, "the reminder");
	assert.deepEqual(received(), ["Will do!", "⏰ Reminder: Stretch!"]);
	const contacts = (await app.get("/api/users", { as: user })).body;
	assert.equal(contacts.find((c) => c._id === aria.id).unreadCount, 2);
});
