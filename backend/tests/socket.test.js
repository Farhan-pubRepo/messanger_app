import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { startApp, waitFor } from "./helpers/testApp.js";

let app;
before(async () => (app = await startApp()));
after(() => app.stop());

// Long enough for an event that should NOT arrive to have arrived.
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

test("a socket without a valid session is refused", async () => {
	const victim = await app.createUser("victim");
	await assert.rejects(app.openSocket(null), /unauthorized/);
	await assert.rejects(app.openSocket({ cookie: "jwt=forged" }), /unauthorized/);
	// The old server believed whatever user id the client put here.
	await assert.rejects(app.openSocket(null, { query: { userId: victim.id } }), /unauthorized/);
});

test("claiming to be someone else in the query changes nothing", async () => {
	const [ann, bob, spy] = [await app.createUser("ann"), await app.createUser("bob"), await app.createUser("spy")];
	const bobSocket = await app.openSocket(bob);
	const spySocket = await app.openSocket(spy, { query: { userId: bob.id } });

	await app.post(`/api/messages/send/${bob.id}`, { as: ann, body: { message: "private" } });

	await waitFor(() => bobSocket.named("newMessage").length === 1, "bob's message");
	await settle();
	assert.equal(spySocket.named("newMessage").length, 0);
});

test("a message reaches every open tab except the one that sent it", async () => {
	const [cal, dee] = [await app.createUser("cal"), await app.createUser("dee")];
	const [sendingTab, otherTab] = [await app.openSocket(cal), await app.openSocket(cal)];
	const [phone, laptop] = [await app.openSocket(dee), await app.openSocket(dee)];

	await app.post(`/api/messages/send/${dee.id}`, {
		as: cal,
		body: { message: "hi dee" },
		headers: { "x-socket-id": sendingTab.id },
	});

	for (const socket of [phone, laptop, otherTab]) {
		await waitFor(() => socket.named("newMessage").length === 1, "a copy of the message");
	}
	await settle();
	assert.equal(sendingTab.named("newMessage").length, 0);
});

test("closing one of two tabs keeps someone online", async () => {
	const [eli, fox] = [await app.createUser("eli"), await app.createUser("fox")];
	const watcher = await app.openSocket(fox);
	const isOnline = () => watcher.named("getOnlineUsers").at(-1)?.includes(eli.id);

	const [tabOne, tabTwo] = [await app.openSocket(eli), await app.openSocket(eli)];
	await waitFor(isOnline, "eli to come online");

	tabOne.close();
	await settle();
	assert.equal(isOnline(), true);

	tabTwo.close();
	await waitFor(() => !isOnline(), "eli to go offline");
});

test("typing goes only to the person being written to, from the real sender", async () => {
	const [gia, hugo, ike] = [await app.createUser("gia"), await app.createUser("hugo"), await app.createUser("ike")];
	const [giaSocket, hugoSocket, ikeSocket] = [
		await app.openSocket(gia),
		await app.openSocket(hugo),
		await app.openSocket(ike),
	];

	giaSocket.emit("typing", { to: hugo.id, isTyping: true, from: ike.id });
	// Junk must not crash the server.
	giaSocket.emit("typing");
	giaSocket.emit("typing", { to: { $ne: 1 } });

	await waitFor(() => hugoSocket.named("typing").length > 0, "the typing event");
	await settle();
	assert.deepEqual(hugoSocket.named("typing"), [{ from: gia.id, isTyping: true }]);
	assert.equal(ikeSocket.named("typing").length, 0);
});

test("reading a thread tells the sender, once", async () => {
	const [jo, kai] = [await app.createUser("jo"), await app.createUser("kai")];
	const joSocket = await app.openSocket(jo);
	await app.post(`/api/messages/send/${kai.id}`, { as: jo, body: { message: "seen this?" } });

	await app.post(`/api/messages/read/${jo.id}`, { as: kai });
	await app.post(`/api/messages/read/${jo.id}`, { as: kai });

	await waitFor(() => joSocket.named("messagesRead").length > 0, "the read receipt");
	await settle();
	const receipts = joSocket.named("messagesRead");
	assert.equal(receipts.length, 1);
	assert.equal(receipts[0].readerId, kai.id);
	assert.equal(receipts[0].senderId, jo.id);
});
