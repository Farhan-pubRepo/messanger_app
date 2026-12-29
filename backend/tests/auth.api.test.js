import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { startApp } from "./helpers/testApp.js";

let app;
before(async () => (app = await startApp()));
after(() => app.stop());

const signupBody = (username, extra = {}) => ({
	fullName: "Test Person",
	username,
	password: "secret1",
	confirmPassword: "secret1",
	gender: "female",
	...extra,
});

test("signup sets an httpOnly session cookie and never returns the password", async () => {
	const res = await app.post("/api/auth/signup", { body: signupBody("newperson") });
	assert.equal(res.status, 201);
	assert.deepEqual(Object.keys(res.body).sort(), ["_id", "fullName", "profilePic", "username"]);

	const cookie = res.headers.get("set-cookie");
	assert.match(cookie, /HttpOnly/);
	assert.match(cookie, /SameSite=Strict/);

	const users = await app.get("/api/users", { headers: { cookie: cookie.split(";")[0] } });
	assert.equal(users.status, 200);
});

test("login accepts the right password and gives one answer for every wrong one", async () => {
	await app.post("/api/auth/signup", { body: signupBody("loginuser") });
	const login = (username, password) => app.post("/api/auth/login", { body: { username, password } });

	assert.equal((await login("loginuser", "secret1")).status, 200);
	const wrongPassword = await login("loginuser", "nope123");
	const wrongUser = await login("nobody", "secret1");
	assert.equal(wrongPassword.status, 400);
	assert.deepEqual(wrongPassword.body, wrongUser.body);
});

test("login refuses query operators in place of a username", async () => {
	await app.post("/api/auth/signup", { body: signupBody("victim") });
	for (const username of [{ $ne: null }, { $gt: "" }, ["victim"], null, 5]) {
		const res = await app.post("/api/auth/login", { body: { username, password: "secret1" } });
		assert.equal(res.status, 400);
		assert.equal(res.headers.get("set-cookie"), null);
	}
});

test("signup checks every field on the server", async () => {
	const status = async (extra) =>
		(await app.post("/api/auth/signup", { body: signupBody("checked", extra) })).status;
	assert.equal(await status({ password: "short", confirmPassword: "short" }), 400);
	assert.equal(await status({ confirmPassword: "different" }), 400);
	assert.equal(await status({ username: "  " }), 400);
	assert.equal(await status({ username: { $ne: 1 } }), 400);
	assert.equal(await status({ fullName: undefined }), 400);
	assert.equal(await status({ gender: "x" }), 400);
	assert.equal(await status({ password: "é".repeat(40), confirmPassword: "é".repeat(40) }), 400);
});

test("two signups racing for one username create one account", async () => {
	const results = await Promise.all(
		Array.from({ length: 5 }, () => app.post("/api/auth/signup", { body: signupBody("racer") }))
	);
	assert.deepEqual(results.map((r) => r.status).sort(), [201, 400, 400, 400, 400]);
	const loser = results.find((r) => r.status === 400);
	assert.equal(loser.body.error, "Username already exists");
	assert.equal(loser.headers.get("set-cookie"), null);
});

test("a missing, tampered or orphaned session is a 401, not a server error", async () => {
	const { default: User } = await import("../models/user.model.js");
	const gone = await app.createUser("gone");
	await User.deleteOne({ _id: gone.id });

	assert.equal((await app.get("/api/users")).status, 401);
	assert.equal((await app.get("/api/users", { headers: { cookie: "jwt=garbage" } })).status, 401);
	assert.equal((await app.get("/api/users", { as: gone })).status, 401);
});

test("broken JSON and unknown routes get clean JSON errors", async () => {
	const broken = await app.post("/api/auth/login", { raw: "{nope" });
	assert.equal(broken.status, 400);
	assert.equal(broken.body.error, "Invalid request body");
	assert.equal((await app.get("/api/nothing-here")).status, 404);
});
