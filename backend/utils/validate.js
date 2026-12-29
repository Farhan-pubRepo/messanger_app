import mongoose from "mongoose";
import { HttpError } from "../middleware/errors.js";

export const MAX_MESSAGE_LENGTH = 2000;

/**
 * Request bodies are JSON, so a "username" can arrive as an object such as
 * {"$ne": null}, which MongoDB would run as a query operator. Every value that
 * reaches a query goes through one of these checks and comes out as a string.
 */
const requireString = (value, label, { min = 1, max }) => {
	if (typeof value !== "string") throw new HttpError(400, `${label} is required`);
	const text = value.trim();
	if (text.length < min) {
		throw new HttpError(400, min > 1 ? `${label} must be at least ${min} characters` : `${label} is required`);
	}
	if (text.length > max) throw new HttpError(400, `${label} must be ${max} characters or fewer`);
	return text;
};

// Passwords are never trimmed: spaces in them are deliberate. bcrypt ignores
// everything past 72 bytes, so longer ones are refused, not silently cut.
const requirePassword = (value) => {
	if (typeof value !== "string" || value.length < 6) {
		throw new HttpError(400, "Password must be at least 6 characters");
	}
	if (Buffer.byteLength(value) > 72) throw new HttpError(400, "Password is too long");
	return value;
};

export const parseSignup = (body = {}) => {
	const fullName = requireString(body.fullName, "Full name", { max: 60 });
	const username = requireString(body.username, "Username", { min: 3, max: 30 });
	const password = requirePassword(body.password);
	if (password !== body.confirmPassword) throw new HttpError(400, "Passwords don't match");
	if (!["male", "female"].includes(body.gender)) throw new HttpError(400, "Gender is required");
	return { fullName, username, password, gender: body.gender };
};

export const parseLogin = (body = {}) => {
	if (typeof body.username !== "string" || typeof body.password !== "string") {
		throw new HttpError(400, "Invalid username or password");
	}
	return { username: body.username.trim(), password: body.password };
};

export const parseMessage = (body = {}) =>
	requireString(body.message, "Message", { max: MAX_MESSAGE_LENGTH });

export const parseId = (value) => {
	if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value)) {
		throw new HttpError(400, "Invalid id");
	}
	return value;
};
