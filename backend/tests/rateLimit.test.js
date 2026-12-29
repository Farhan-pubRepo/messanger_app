import { test } from "node:test";
import assert from "node:assert/strict";
import { rateLimit } from "../middleware/rateLimit.js";

test("the window opens again after it ends, and each key has its own", () => {
	let time = 0;
	const limit = rateLimit({ windowMs: 1000, max: 2, key: (req) => req.user, now: () => time });
	const headers = {};
	const hit = (user) => {
		let error;
		limit({ user }, { set: (name, value) => (headers[name] = value) }, (e) => (error = e));
		return error?.status ?? "ok";
	};

	assert.deepEqual([hit("a"), hit("a"), hit("a")], ["ok", "ok", 429]);
	assert.equal(hit("b"), "ok");
	assert.equal(headers["Retry-After"], "1");
	time = 1000;
	assert.equal(hit("a"), "ok");
});
