import { asyncHandler, HttpError } from "../middleware/errors.js";
import User from "../models/user.model.js";
import { queueAIReply } from "../services/aiReplies.js";
import { getHistory, markRead, postMessage } from "../services/chat.service.js";
import { parseId, parseMessage } from "../utils/validate.js";

export const sendMessage = asyncHandler(async (req, res) => {
	const receiverId = parseId(req.params.id);
	const text = parseMessage(req.body);
	if (receiverId === String(req.user._id)) throw new HttpError(400, "You can't message yourself");

	const receiver = await User.findById(receiverId).select("isAI").lean();
	if (!receiver) throw new HttpError(404, "User not found");

	const message = await postMessage({
		senderId: req.user._id,
		receiverId,
		text,
		exceptSocketId: req.get("x-socket-id"),
	});

	// Respond first so the sender isn't blocked on the model call. The reply is
	// written in the background and arrives over the socket.
	res.status(201).json(message);

	if (receiver.isAI) {
		queueAIReply({
			conversationId: message.conversationId,
			aiUserId: receiverId,
			humanId: String(req.user._id),
		});
	}
});

export const getMessages = asyncHandler(async (req, res) => {
	const page = await getHistory({
		userId: req.user._id,
		otherId: parseId(req.params.id),
		before: req.query.before === undefined ? undefined : parseId(req.query.before),
	});
	res.status(200).json(page);
});

export const markMessagesRead = asyncHandler(async (req, res) => {
	const updated = await markRead({ readerId: req.user._id, senderId: parseId(req.params.id) });
	res.status(200).json({ updated });
});
