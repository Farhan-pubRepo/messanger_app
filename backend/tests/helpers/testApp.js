import http from "node:http";
import { once } from "node:events";
import jwt from "jsonwebtoken";
import { MongoMemoryServer } from "mongodb-memory-server";
import { io as connect } from "socket.io-client";

/**
 * Start the real app (routes, sockets, MongoDB) on a random port. Each test
 * file runs in its own process, so each gets its own database.
 */
export const startApp = async (env = {}) => {
	const mongo = await MongoMemoryServer.create();
	Object.assign(process.env, {
		JWT_SECRET: "test-secret",
		NODE_ENV: "development",
		AI_PROVIDER: "ollama",
		OLLAMA_HOST: "http://127.0.0.1:9", // nothing listens here
		...env,
	});

	// Imported here, not at the top, so they see the environment above.
	const { default: mongoose } = await import("mongoose");
	const { default: User } = await import("../../models/user.model.js");
	const { server, io } = await import("../../app.js");
	await mongoose.connect(mongo.getUri("test"));
	await Promise.all(Object.values(mongoose.models).map((model) => model.init())); // build indexes

	server.listen(0);
	await once(server, "listening");
	const url = `http://127.0.0.1:${server.address().port}`;
	const sockets = [];

	const request = async (method, path, { as, body, headers = {}, raw } = {}) => {
		const res = await fetch(url + path, {
			method,
			headers: {
				...(body === undefined && raw === undefined ? {} : { "Content-Type": "application/json" }),
				...(as ? { cookie: as.cookie } : {}),
				...headers,
			},
			body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
		});
		return { status: res.status, headers: res.headers, body: await res.json() };
	};

	/** A user straight in the database, already logged in. */
	const createUser = async (username, fields = {}) => {
		const user = await User.create({
			fullName: username,
			username,
			password: "not-a-real-hash",
			gender: "female",
			...fields,
		});
		const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET);
		return { id: String(user._id), cookie: `jwt=${token}` };
	};

	/** Open a socket and record every event it gets. */
	const openSocket = async (user, options = {}) => {
		const socket = connect(url, {
			forceNew: true,
			reconnection: false,
			extraHeaders: user ? { cookie: user.cookie } : {},
			...options,
		});
		sockets.push(socket);
		socket.events = [];
		socket.onAny((name, payload) => socket.events.push({ name, payload }));
		socket.named = (name) => socket.events.filter((e) => e.name === name).map((e) => e.payload);
		await new Promise((resolve, reject) => {
			socket.once("connect", resolve);
			socket.once("connect_error", reject);
		});
		return socket;
	};

	const stop = async () => {
		sockets.forEach((socket) => socket.close());
		await io.close(); // closes the HTTP server too
		await mongoose.disconnect();
		await mongo.stop();
	};

	return {
		url,
		get: (path, options) => request("GET", path, options),
		post: (path, options) => request("POST", path, options),
		createUser,
		openSocket,
		stop,
	};
};

/** Wait until check() is truthy. Fails with a clear message instead of hanging. */
export const waitFor = async (check, what, timeoutMs = 10000) => {
	const deadline = Date.now() + timeoutMs;
	for (;;) {
		const value = await check();
		if (value) return value;
		if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
};

/**
 * A stand-in for Ollama. reply(body, send) is called per chat request and
 * streams by calling send with message pieces. If it throws, the connection
 * drops partway, like a crashed model.
 */
export const startFakeOllama = async (reply, { model = "test-model" } = {}) => {
	const requests = [];
	const server = http.createServer(async (req, res) => {
		if (req.url === "/api/tags") {
			return res.end(JSON.stringify({ models: [{ name: `${model}:latest` }] }));
		}
		let text = "";
		for await (const chunk of req) text += chunk;
		const body = JSON.parse(text);
		requests.push(body);
		try {
			await reply(body, (message) => res.write(JSON.stringify({ message, done: false }) + "\n"));
		} catch {
			return res.destroy();
		}
		res.end(JSON.stringify({ message: { role: "assistant", content: "" }, done: true }) + "\n");
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	return {
		requests,
		env: { OLLAMA_HOST: `http://127.0.0.1:${server.address().port}`, OLLAMA_MODEL: model },
		stop: () => new Promise((resolve) => server.close(resolve)),
	};
};
