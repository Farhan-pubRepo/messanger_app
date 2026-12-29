import Message from "../models/message.model.js";
import { getReceiverSocketId, io } from "../socket/socket.js";

/**
 * Save a message from the AI friend into a conversation and push it to the
 * human over their socket, the same way a message from a person arrives.
 * Used for normal replies and for reminders the scheduler sends later.
 */
export const deliverAIMessage = async ({ conversation, aiUserId, humanId, text }) => {
	const aiMessage = new Message({
		senderId: aiUserId,
		receiverId: humanId,
		message: text,
	});

	conversation.messages.push(aiMessage._id);
	await Promise.all([conversation.save(), aiMessage.save()]);

	const humanSocketId = getReceiverSocketId(String(humanId));
	if (humanSocketId) {
		io.to(humanSocketId).emit("newMessage", aiMessage);
	}

	return aiMessage;
};
