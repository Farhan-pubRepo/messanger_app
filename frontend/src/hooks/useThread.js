import { useCallback, useEffect, useState } from "react";
import { useAuthContext } from "../context/AuthContext";
import { api } from "../utils/api";
import { threadOf } from "../utils/chatState";
import useChat from "../zustand/useChat";

const usePageVisible = () => {
	const [visible, setVisible] = useState(document.visibilityState === "visible");
	useEffect(() => {
		const update = () => setVisible(document.visibilityState === "visible");
		document.addEventListener("visibilitychange", update);
		return () => document.removeEventListener("visibilitychange", update);
	}, []);
	return visible;
};

/** Loads the open conversation, pages back through it, and marks it read. */
const useThread = (userId) => {
	const { authUser } = useAuthContext();
	const thread = useChat((state) => threadOf(state, userId));
	const unreadCount = useChat((state) => state.contacts.find((c) => c._id === userId)?.unreadCount ?? 0);
	const [loadingOlder, setLoadingOlder] = useState(false);
	const pageVisible = usePageVisible();

	const load = useCallback(async () => {
		const chat = useChat.getState();
		chat.threadLoading(userId);
		try {
			chat.threadLoaded(userId, await api(`/messages/${userId}`));
		} catch {
			chat.threadFailed(userId);
		}
	}, [userId]);

	useEffect(() => {
		if (thread.status === "idle") load();
	}, [thread.status, load]);

	const oldestId = thread.messages.find((m) => !m.status)?._id;
	const loadOlder = async () => {
		if (loadingOlder || !thread.hasMore || !oldestId) return;
		setLoadingOlder(true);
		try {
			useChat.getState().olderLoaded(userId, await api(`/messages/${userId}?before=${oldestId}`));
		} catch {
			// Scrolling up again retries.
		} finally {
			setLoadingOlder(false);
		}
	};

	const hasUnread = unreadCount > 0 || thread.messages.some((m) => m.senderId === userId && !m.readAt);
	useEffect(() => {
		// Open in a background tab doesn't count as read.
		if (!hasUnread || !pageVisible) return;
		useChat
			.getState()
			.threadRead({ readerId: authUser._id, senderId: userId, readAt: new Date().toISOString() }, authUser._id);
		api(`/messages/read/${userId}`, { method: "POST" }).catch(() => {});
	}, [hasUnread, pageVisible, userId, authUser._id]);

	return { ...thread, load, loadOlder, loadingOlder };
};

export default useThread;
