import { useAuthContext } from "../context/AuthContext";
import { useSocketContext } from "../context/SocketContext";
import { api } from "../utils/api";
import useChat from "../zustand/useChat";

let lastLocalId = 0;

/**
 * Sending shows the message straight away and confirms it in the background.
 * If that fails it stays in the chat, marked, so nothing typed is ever lost.
 */
const useSendMessage = () => {
	const { authUser } = useAuthContext();
	const { socket } = useSocketContext();

	const deliver = async (message) => {
		const chat = useChat.getState();
		chat.messageSending(message);
		try {
			const saved = await api(`/messages/send/${message.receiverId}`, {
				method: "POST",
				body: { message: message.message },
				// So the server doesn't echo it back to this tab.
				headers: socket?.id ? { "X-Socket-Id": socket.id } : {},
			});
			chat.messageSent(message._id, saved, authUser._id);
		} catch (error) {
			chat.messageFailed({ ...message, error: error.message });
		}
	};

	const send = (receiverId, text) =>
		deliver({
			_id: `local-${++lastLocalId}`,
			senderId: authUser._id,
			receiverId,
			message: text,
			createdAt: new Date().toISOString(),
			readAt: null,
		});

	return { send, retry: deliver };
};

export default useSendMessage;
