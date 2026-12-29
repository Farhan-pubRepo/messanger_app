import { useEffect } from "react";
import notificationSound from "../assets/sounds/notification.mp3";
import { useAuthContext } from "../context/AuthContext";
import { useSocketContext } from "../context/SocketContext";
import { api } from "../utils/api";
import { peerOf } from "../utils/chatState";
import useChat from "../zustand/useChat";

// Longer than the gap between "still typing" events, so the dots don't flicker,
// and short enough that they vanish soon after someone closes their laptop.
const TYPING_TIMEOUT_MS = 5000;

export const loadContacts = async () => {
	try {
		useChat.getState().setContacts(await api("/users"));
	} catch {
		// Keep showing the list we have if a background refresh fails.
		if (useChat.getState().contactsStatus !== "ready") useChat.getState().contactsFailed();
	}
};

/**
 * Feeds everything the server pushes into the store. Mounted once for the whole
 * chat screen, so messages count as unread even with no conversation open.
 */
const useChatSync = () => {
	const { socket } = useSocketContext();
	const { authUser } = useAuthContext();
	const myId = authUser._id;

	useEffect(() => {
		loadContacts();
	}, []);

	useEffect(() => {
		if (!socket) return;
		const chat = useChat.getState;
		const typingTimers = new Map();

		const onNewMessage = (message) => {
			const peer = peerOf(message, myId);
			chat().messageReceived(message, myId);
			// Someone who signed up after this page loaded.
			if (!chat().contacts.some((c) => c._id === peer)) loadContacts();

			const isOnScreen = chat().selectedId === peer && document.visibilityState === "visible";
			if (message.senderId !== myId && !isOnScreen) {
				// Browsers block sound until the page has been clicked once.
				new Audio(notificationSound).play().catch(() => {});
			}
		};

		const onTyping = ({ from, isTyping }) => {
			clearTimeout(typingTimers.get(from));
			chat().typingChanged(from, isTyping);
			if (isTyping) {
				typingTimers.set(from, setTimeout(() => chat().typingChanged(from, false), TYPING_TIMEOUT_MS));
			}
		};

		// Also runs on the first connection, which covers anything that arrived
		// between the first page load and the socket opening.
		const onConnect = () => {
			chat().threadsStale();
			loadContacts();
		};

		const handlers = {
			connect: onConnect,
			newMessage: onNewMessage,
			typing: onTyping,
			messagesRead: (event) => chat().threadRead(event, myId),
			aiDraft: ({ from, text }) => chat().draftChanged(from, text),
		};
		for (const [event, handler] of Object.entries(handlers)) socket.on(event, handler);

		return () => {
			for (const [event, handler] of Object.entries(handlers)) socket.off(event, handler);
			typingTimers.forEach(clearTimeout);
		};
	}, [socket, myId]);
};

export default useChatSync;
