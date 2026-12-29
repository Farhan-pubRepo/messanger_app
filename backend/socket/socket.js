import http from "http";
import cookieParser from "cookie-parser";
import express from "express";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { verifyToken } from "../utils/generateToken.js";

const app = express();
const server = http.createServer(app);

// No CORS config on purpose: the page and the socket share an origin, in
// production because Express serves the build, in development through Vite's proxy.
const io = new Server(server);

// userId -> number of open connections. A count, not one socket id, so closing
// one of two tabs doesn't mark someone offline or stop their messages.
const connections = new Map();

const roomFor = (userId) => `user:${userId}`;
const onlineUserIds = () => [...connections.keys()];

/** Send an event to every tab and device a user has open. */
export const emitToUser = (userId, event, payload, { exceptSocketId } = {}) => {
	const target = io.to(roomFor(userId));
	(exceptSocketId ? target.except(exceptSocketId) : target).emit(event, payload);
};

// Who a socket belongs to comes from the signed session cookie, the same one
// the HTTP routes check. Nothing the client says about its identity is trusted.
io.engine.use(cookieParser());
io.use((socket, next) => {
	const userId = verifyToken(socket.request.cookies?.jwt);
	if (!userId) return next(new Error("unauthorized"));
	socket.data.userId = userId;
	next();
});

io.on("connection", (socket) => {
	const { userId } = socket.data;
	socket.join(roomFor(userId));

	const open = connections.get(userId) ?? 0;
	connections.set(userId, open + 1);
	if (open === 0) io.emit("getOnlineUsers", onlineUserIds());
	else socket.emit("getOnlineUsers", onlineUserIds());

	socket.on("typing", (payload) => {
		const { to, isTyping } = payload ?? {};
		if (typeof to !== "string" || !mongoose.isObjectIdOrHexString(to)) return;
		emitToUser(to, "typing", { from: userId, isTyping: Boolean(isTyping) });
	});

	socket.on("disconnect", () => {
		const left = connections.get(userId) - 1;
		if (left > 0) {
			connections.set(userId, left);
			return;
		}
		connections.delete(userId);
		io.emit("getOnlineUsers", onlineUserIds());
	});
});

export { app, io, server };
