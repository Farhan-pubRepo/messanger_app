import path from "path";
import { fileURLToPath } from "url";
import express from "express";
import cookieParser from "cookie-parser";

import authRoutes from "./routes/auth.routes.js";
import messageRoutes from "./routes/message.routes.js";
import userRoutes from "./routes/user.routes.js";
import { errorHandler, HttpError, requireDatabase } from "./middleware/errors.js";
import { app, io, server } from "./socket/socket.js";

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "frontend", "dist");

// Behind Render's proxy the client address is in X-Forwarded-For. Anywhere else
// that header is just user input, so it is only trusted in production.
if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);

app.use(express.json());
app.use(cookieParser());

app.use("/api", requireDatabase);
app.use("/api/auth", authRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/users", userRoutes);
app.use("/api", (req, res, next) => next(new HttpError(404, "Not found")));

app.use(express.static(DIST));
app.get("*", (req, res) => {
	res.sendFile(path.join(DIST, "index.html"));
});

app.use(errorHandler);

export { app, io, server };
