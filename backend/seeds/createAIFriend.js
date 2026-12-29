/**
 * Creates (or updates) the AI friend account so it shows up in the sidebar
 * like any other contact.
 *
 *   node backend/seeds/createAIFriend.js
 *
 * Safe to re-run — it upserts by username.
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import User from "../models/user.model.js";
import { runAsScript } from "./runAsScript.js";

const USERNAME = "aria";

export const createAIFriend = async () => {
	const existing = await User.findOne({ username: USERNAME });
	if (existing) {
		existing.isAI = true;
		await existing.save();
		console.log(`Updated existing AI friend: ${existing.fullName} (@${USERNAME})`);
		return existing;
	}

	// Nobody logs into this account, so give it an unguessable password rather
	// than a known placeholder.
	const password = crypto.randomBytes(32).toString("hex");
	const aiUser = await User.create({
		fullName: "Aria",
		username: USERNAME,
		password: await bcrypt.hash(password, 10),
		gender: "female",
		// Empty: the client renders initials locally, no external avatar host.
		profilePic: "",
		isAI: true,
	});
	console.log(`Created AI friend: ${aiUser.fullName} (@${USERNAME})`);
	return aiUser;
};

runAsScript(import.meta.url, createAIFriend);
