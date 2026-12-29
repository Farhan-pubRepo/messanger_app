/**
 * Sets up the demo account used by the public deployment, so a visitor can look
 * around without signing up first. Creates the account, a few contacts and some
 * conversation history, otherwise every thread opens empty and the demo shows
 * nothing.
 *
 *   node backend/seeds/createDemoUser.js
 *
 * Safe to re-run — it upserts the accounts and rebuilds the seeded threads.
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import Conversation, { conversationKey } from "../models/conversation.model.js";
import Message from "../models/message.model.js";
import Reminder from "../models/reminder.model.js";
import User from "../models/user.model.js";
import { runAsScript } from "./runAsScript.js";

const USERNAME = "demo";
const PASSWORD = "demo1234";
const MINUTE = 60 * 1000;

// minutesAgo is when the thread's last message was sent. In the lines, "them"
// is the contact and "demo" is the visitor. unread is how many of the contact's
// last messages the visitor hasn't opened yet.
const THREADS = [
	{
		contact: { fullName: "Maya Torres", username: "maya", gender: "female" },
		minutesAgo: 6,
		unread: 2,
		lines: [
			["them", "did the deploy go through?"],
			["demo", "yep, went out about an hour ago"],
			["them", "nice. any issues with the socket connection in prod?"],
			["demo", "none so far, it's picking up the origin correctly now"],
			["them", "good, that one was annoying"],
			["them", "want to grab lunch and go over the next one?"],
		],
	},
	{
		contact: { fullName: "Devin Park", username: "devin", gender: "male" },
		minutesAgo: 60 * 26,
		unread: 0,
		lines: [
			["them", "hey, you around this weekend?"],
			["demo", "should be, what's up?"],
			["them", "few of us are heading to the coast saturday"],
			["demo", "i'm in. what time are you leaving?"],
			["them", "9ish, i'll swing by and grab you"],
			["demo", "perfect, see you then 🤙"],
		],
	},
	{
		contact: { fullName: "Priya Nair", username: "priya", gender: "female" },
		minutesAgo: 60 * 24 * 4,
		unread: 0,
		lines: [
			["demo", "thanks for the book rec, finished it last night"],
			["them", "already?? ok what did you think of the ending"],
			["demo", "did not see it coming at all"],
			["them", "right?! i have two more in the same vein if you want them"],
		],
	},
];

const upsertUser = async ({ password, ...fields }) => {
	const existing = await User.findOne({ username: fields.username });
	if (existing && !password) return existing;

	// Contacts are never logged into, so they get an unguessable password.
	const secret = password ?? crypto.randomBytes(32).toString("hex");
	const user = existing ?? new User({ ...fields, profilePic: "" });
	user.password = await bcrypt.hash(secret, 10);
	return user.save();
};

export const createDemoUser = async () => {
	const demo = await upsertUser({
		fullName: "Demo User",
		username: USERNAME,
		gender: "male",
		password: PASSWORD,
	});
	console.log(`Demo account ready: @${USERNAME} / ${PASSWORD}`);

	// Clear anything a previous run (or a visitor) left behind.
	await Promise.all([
		Message.deleteMany({ $or: [{ senderId: demo._id }, { receiverId: demo._id }] }),
		Conversation.deleteMany({ participants: demo._id }),
		Reminder.deleteMany({ userId: demo._id }),
	]);

	// Oldest thread first: history is ordered by id, and ids follow insertion.
	for (const { contact, minutesAgo, unread, lines } of [...THREADS].reverse()) {
		const them = await upsertUser(contact);
		const conversation = await Conversation.create({
			key: conversationKey(demo._id, them._id),
			participants: [demo._id, them._id],
		});

		// Spaced four minutes apart so it reads like a real conversation rather
		// than a bulk insert.
		const lastAt = Date.now() - minutesAgo * MINUTE;
		const docs = lines.map(([who, message], i) => {
			const sentAt = new Date(lastAt - (lines.length - 1 - i) * 4 * MINUTE);
			const isUnread = who === "them" && i >= lines.length - unread;
			return {
				conversationId: conversation._id,
				senderId: who === "demo" ? demo._id : them._id,
				receiverId: who === "demo" ? them._id : demo._id,
				message,
				readAt: isUnread ? null : sentAt,
				createdAt: sentAt,
				updatedAt: sentAt,
			};
		});
		// timestamps:false so our explicit createdAt survives the insert.
		await Message.insertMany(docs, { timestamps: false });
		console.log(`  seeded ${docs.length} messages with ${them.fullName}`);
	}
	return demo;
};

runAsScript(import.meta.url, createDemoUser);
