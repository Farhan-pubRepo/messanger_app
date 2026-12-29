import Conversation, { conversationKey } from "../models/conversation.model.js";
import Message from "../models/message.model.js";
import { emitToUser } from "../socket/socket.js";

export const PAGE_SIZE = 30;

const findOrCreateConversation = (userA, userB) =>
	Conversation.findOneAndUpdate(
		{ key: conversationKey(userA, userB) },
		{ $setOnInsert: { participants: [userA, userB] } },
		{ upsert: true, returnDocument: "after" }
	).lean();

/**
 * Save a message and push it to everyone who should see it: the receiver, and
 * the sender's other tabs. exceptSocketId is the tab that sent it, which already
 * has the message on screen.
 */
export const postMessage = async ({ senderId, receiverId, text, exceptSocketId }) => {
	const conversation = await findOrCreateConversation(senderId, receiverId);
	const message = await Message.create({
		conversationId: conversation._id,
		senderId,
		receiverId,
		message: text,
	});

	emitToUser(receiverId, "newMessage", message);
	emitToUser(senderId, "newMessage", message, { exceptSocketId });

	return message;
};

/**
 * One page of history, oldest first. `before` is the id of the oldest message
 * the client already has. Paging by id instead of by offset means messages that
 * arrive in the meantime can't shift the pages.
 */
export const getHistory = async ({ userId, otherId, before, limit = PAGE_SIZE }) => {
	const conversation = await Conversation.findOne({ key: conversationKey(userId, otherId) }).lean();
	if (!conversation) return { messages: [], hasMore: false };

	const newestFirst = await Message.find({
		conversationId: conversation._id,
		...(before ? { _id: { $lt: before } } : {}),
	})
		.sort({ _id: -1 })
		.limit(limit + 1) // one extra tells us whether there is another page
		.lean();

	return {
		messages: newestFirst.slice(0, limit).reverse(),
		hasMore: newestFirst.length > limit,
	};
};

/**
 * Mark what senderId sent to readerId as read, and tell both of them. With
 * `upTo`, anything sent after that message id stays unread.
 */
export const markRead = async ({ readerId, senderId, upTo }) => {
	const readAt = new Date();
	const { modifiedCount } = await Message.updateMany(
		{ receiverId: readerId, readAt: null, senderId, ...(upTo ? { _id: { $lte: upTo } } : {}) },
		{ $set: { readAt } }
	);

	if (modifiedCount > 0) {
		const event = { readerId: String(readerId), senderId: String(senderId), readAt };
		emitToUser(senderId, "messagesRead", event);
		emitToUser(readerId, "messagesRead", event);
	}
	return modifiedCount;
};

/** Last message and unread count for each person userId has talked to. */
export const getConversationSummaries = async (userId) => {
	const [threads, unread] = await Promise.all([
		Conversation.aggregate([
			{ $match: { participants: userId } },
			{
				$lookup: {
					from: Message.collection.name,
					localField: "_id",
					foreignField: "conversationId",
					pipeline: [
						{ $sort: { _id: -1 } },
						{ $limit: 1 },
						{ $project: { message: 1, senderId: 1, createdAt: 1 } },
					],
					as: "last",
				},
			},
		]),
		Message.aggregate([
			{ $match: { receiverId: userId, readAt: null } },
			{ $group: { _id: "$senderId", count: { $sum: 1 } } },
		]),
	]);

	const unreadBySender = new Map(unread.map((row) => [String(row._id), row.count]));
	const summaries = new Map();
	for (const thread of threads) {
		const otherId = thread.participants.map(String).find((id) => id !== String(userId));
		summaries.set(otherId, {
			lastMessage: thread.last[0] ?? null,
			unreadCount: unreadBySender.get(otherId) ?? 0,
		});
	}
	return summaries;
};
