import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import User from "../models/user.model.js";
import { waitFor } from "./helpers/testApp.js";

// AI_PROVIDER in .env was once ignored: the AI service read it while being
// imported, before the file was loaded. Only starting the real server from a
// real .env catches that.
test("switching AI_PROVIDER in .env really switches the provider", async (t) => {
	const mongo = await MongoMemoryServer.create();
	const dir = await mkdtemp(path.join(tmpdir(), "chat-env-"));
	const port = 20000 + Math.floor(Math.random() * 20000);
	await writeFile(
		path.join(dir, ".env"),
		[
			`PORT=${port}`,
			`MONGO_DB_URI=${mongo.getUri("env")}`,
			"JWT_SECRET=x",
			"NODE_ENV=development",
			"AI_PROVIDER=anthropic",
		].join("\n")
	);

	const env = { PATH: process.env.PATH, HOME: process.env.HOME };
	const server = spawn(process.execPath, [path.resolve("backend/server.js")], { cwd: dir, env });
	t.after(async () => {
		server.kill();
		await mongoose.disconnect();
		await mongo.stop();
		await rm(dir, { recursive: true });
	});
	let log = "";
	server.stdout.on("data", (chunk) => (log += chunk));
	server.stderr.on("data", (chunk) => (log += chunk));
	await waitFor(() => log.includes("Connected to MongoDB"), `the server to start: ${log}`, 20000);

	const url = `http://127.0.0.1:${port}`;
	const post = (route, body, cookie = "") =>
		fetch(url + route, {
			method: "POST",
			headers: { "Content-Type": "application/json", cookie },
			body: JSON.stringify(body),
		});

	await mongoose.connect(mongo.getUri("env"));
	const aria = await User.create({ fullName: "Aria", username: "aria", password: "not-a-real-hash", gender: "female", isAI: true });

	const signup = await post("/api/auth/signup", {
		fullName: "Me",
		username: "myself",
		password: "secret1",
		confirmPassword: "secret1",
		gender: "male",
	});
	const cookie = signup.headers.get("set-cookie").split(";")[0];
	await post(`/api/messages/send/${aria._id}`, { message: "hi" }, cookie);

	const reply = await waitFor(async () => {
		const res = await fetch(`${url}/api/messages/${aria._id}`, { headers: { cookie } });
		return (await res.json()).messages[1];
	}, "Aria's reply");
	assert.match(reply.message, /ANTHROPIC_API_KEY/);
});
