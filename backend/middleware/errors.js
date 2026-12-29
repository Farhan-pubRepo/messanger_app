import mongoose from "mongoose";

/** An error whose message is safe to show to the client. */
export class HttpError extends Error {
	constructor(status, message) {
		super(message);
		this.status = status;
	}
}

/** Lets a route be async: anything it throws goes to errorHandler. */
export const asyncHandler = (handler) => (req, res, next) =>
	Promise.resolve(handler(req, res, next)).catch(next);

/**
 * Fail fast while MongoDB is unreachable. Without this, Mongoose queues each
 * query for ten seconds and the user gets an unexplained 500.
 */
export const requireDatabase = (req, res, next) => {
	if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) {
		return next(new HttpError(503, "The database is unavailable right now. Try again in a minute."));
	}
	next();
};

// Express recognises an error handler by its four arguments.
// eslint-disable-next-line no-unused-vars
export const errorHandler = (error, req, res, next) => {
	if (error instanceof HttpError) {
		return res.status(error.status).json({ error: error.message });
	}
	// express.json() rejects malformed or oversized bodies with a 4xx status.
	if (error.status >= 400 && error.status < 500) {
		return res.status(error.status).json({ error: "Invalid request body" });
	}
	console.error(`${req.method} ${req.originalUrl} failed:`, error);
	res.status(500).json({ error: "Internal server error" });
};
