import { test } from "node:test";
import assert from "node:assert/strict";
import * as chat from "../src/utils/chatState.js";
import { formatDay } from "../src/utils/formatTime.js";
import { layoutMessages } from "../src/utils/messageList.js";

const ME = "me";
const at = (minute) => new Date(2026, 11, 21, 12, minute).toISOString();

// Ids sort in the order messages were saved, like the real ones.
const msg = (n, from, to, extra = {}) => ({
	_id: `id-${String(n).padStart(3, "0")}`,
	senderId: from,
	receiverId: to,
	message: `m${n}`,
	createdAt: at(n),
	readAt: null,
	...extra,
});

const state = (changes = {}) => ({
	contacts: ["ann", "bob"].map((id) => ({ _id: id, fullName: id, lastMessage: null, unreadCount: 0 })),
	threads: {},
	typing: {},
	drafts: {},
	...changes,
});
const apply = (current, changes) => ({ ...current, ...changes });
const texts = (s, id) => chat.threadOf(s, id).messages.map((m) => m.message);
const contact = (s, id) => s.contacts.find((c) => c._id === id);
const loaded = (s, id, messages = [], hasMore = false) =>
	apply(s, chat.threadLoaded(s, id, { messages, hasMore }));

test("a message from Bob never lands in the open chat with Ann", () => {
	let s = loaded(loaded(state(), "ann", [msg(1, "ann", ME)]), "bob");
	s = apply(s, chat.messageReceived(s, msg(2, "bob", ME), ME));
	assert.deepEqual(texts(s, "ann"), ["m1"]);
	assert.deepEqual(texts(s, "bob"), ["m2"]);
	assert.equal(contact(s, "bob").unreadCount, 1);
	assert.equal(contact(s, "ann").unreadCount, 0);
});

test("the same message arriving twice is shown and counted once", () => {
	let s = loaded(state(), "ann");
	s = apply(s, chat.messageReceived(s, msg(1, "ann", ME), ME));
	s = apply(s, chat.messageReceived(s, msg(1, "ann", ME), ME));
	assert.deepEqual(texts(s, "ann"), ["m1"]);
	assert.equal(contact(s, "ann").unreadCount, 1);
});

test("a reply that beats my own send confirmation still sorts after it", () => {
	let s = loaded(state(), "ann");
	const local = { ...msg(0, ME, "ann"), _id: "local-1", message: "hi" };
	s = apply(s, chat.messageSending(s, local));
	assert.equal(chat.threadOf(s, "ann").messages[0].status, "sending");

	s = apply(s, chat.messageReceived(s, msg(2, "ann", ME, { message: "hey!" }), ME));
	s = apply(s, chat.messageSent(s, "local-1", msg(1, ME, "ann", { message: "hi" }), ME));
	assert.deepEqual(texts(s, "ann"), ["hi", "hey!"]);
	assert.ok(chat.threadOf(s, "ann").messages.every((m) => !m.status));
});

test("a failed message stays in the chat and can be sent again", () => {
	let s = loaded(state(), "ann");
	const local = { ...msg(0, ME, "ann"), _id: "local-1", message: "important" };
	s = apply(s, chat.messageSending(s, local));
	s = apply(s, chat.messageFailed(s, { ...local, error: "offline" }));
	assert.deepEqual([texts(s, "ann"), chat.threadOf(s, "ann").messages[0].status], [["important"], "failed"]);

	// Reconnecting refetches the thread. The unsent message must survive that.
	s = apply(s, chat.threadsStale(s));
	s = loaded(s, "ann", [msg(1, "ann", ME)]);
	assert.deepEqual(texts(s, "ann"), ["m1", "important"]);

	s = apply(s, chat.messageSending(s, local));
	s = apply(s, chat.messageSent(s, "local-1", msg(2, ME, "ann", { message: "important" }), ME));
	assert.deepEqual(texts(s, "ann"), ["m1", "important"]);
});

test("a message that arrives while history is loading isn't lost", () => {
	let s = apply(state(), chat.threadLoading(state(), "ann"));
	s = apply(s, chat.messageReceived(s, msg(3, "ann", ME), ME));
	s = loaded(s, "ann", [msg(1, "ann", ME), msg(2, ME, "ann")]);
	assert.deepEqual(texts(s, "ann"), ["m1", "m2", "m3"]);
});

test("reloading after a long disconnect replaces old history instead of leaving a gap", () => {
	let s = loaded(state(), "ann", [msg(1, "ann", ME), msg(2, "ann", ME)]);
	s = apply(s, chat.threadsStale(s));
	s = loaded(s, "ann", [msg(50, "ann", ME), msg(51, "ann", ME)], true);
	assert.deepEqual(texts(s, "ann"), ["m50", "m51"]);
	assert.equal(chat.threadOf(s, "ann").hasMore, true);

	s = apply(s, chat.olderLoaded(s, "ann", { messages: [msg(48, "ann", ME), msg(49, "ann", ME)], hasMore: false }));
	assert.deepEqual(texts(s, "ann"), ["m48", "m49", "m50", "m51"]);
});

test("read receipts mark the right side's messages", () => {
	let s = loaded(state(), "ann", [msg(1, ME, "ann"), msg(2, "ann", ME)]);
	s = { ...s, contacts: s.contacts.map((c) => ({ ...c, unreadCount: 1 })) };
	const read = (id) => Boolean(chat.threadOf(s, "ann").messages.find((m) => m._id === id).readAt);

	s = apply(s, chat.threadRead(s, { readerId: "ann", senderId: ME, readAt: at(5) }, ME));
	assert.deepEqual([read("id-001"), read("id-002")], [true, false]);
	assert.equal(contact(s, "ann").unreadCount, 1); // Ann reading mine doesn't clear hers

	s = apply(s, chat.threadRead(s, { readerId: ME, senderId: "ann", readAt: at(6) }, ME));
	assert.equal(read("id-002"), true);
	assert.deepEqual([contact(s, "ann").unreadCount, contact(s, "bob").unreadCount], [0, 1]);
});

test("the finished message replaces the typing dots and the draft", () => {
	let s = loaded(state(), "ann");
	s = apply(s, chat.typingChanged(s, "ann", true));
	s = apply(s, chat.draftChanged(s, "ann", "Hey th"));
	s = apply(s, chat.typingChanged(s, "bob", true));
	s = apply(s, chat.messageReceived(s, msg(1, "ann", ME), ME));
	assert.deepEqual([s.typing, s.drafts], [{ bob: true }, {}]);
});

test("contacts sort by latest message, then by name", () => {
	const contacts = [
		{ fullName: "Zoe", lastMessage: null },
		{ fullName: "Old", lastMessage: { createdAt: at(1) } },
		{ fullName: "Amy", lastMessage: null },
		{ fullName: "New", lastMessage: { createdAt: at(9) } },
	];
	assert.deepEqual(chat.sortContacts(contacts).map((c) => c.fullName), ["New", "Old", "Amy", "Zoe"]);
});

test("messages group by person, time gap and day", () => {
	const nextDay = new Date(2026, 11, 22, 0, 1).toISOString();
	const layout = layoutMessages([
		msg(1, "ann", ME),
		msg(2, "ann", ME),
		msg(3, ME, "ann"),
		msg(20, ME, "ann"),
		msg(21, ME, "ann", { createdAt: nextDay }),
	]);
	assert.deepEqual(layout.map((l) => l.startsGroup), [true, false, true, true, true]);
	assert.deepEqual(layout.map((l) => l.endsGroup), [false, true, true, true, true]);
	assert.deepEqual(layout.map((l) => l.startsDay), [true, false, false, false, true]);
});

test("day labels", () => {
	const now = new Date(2026, 11, 21, 0, 5);
	assert.equal(formatDay(new Date(2026, 11, 21, 0, 1), now), "Today");
	assert.equal(formatDay(new Date(2026, 11, 20, 23, 59), now), "Yesterday");
	assert.match(formatDay(new Date(2025, 11, 1), now), /2025/);
});
