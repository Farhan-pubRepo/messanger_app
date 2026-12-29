/**
 * How the chat changes when something happens, as plain functions with no React
 * and no network, so every rule here can be unit tested. The store in
 * zustand/useChat.js applies them.
 *
 * threads is keyed by the other person's id. Every incoming message is filed
 * under the person it belongs to, never under "whatever chat is open".
 */

const EMPTY_THREAD = { messages: [], hasMore: false, status: "idle" };

export const threadOf = (state, userId) => state.threads[userId] ?? EMPTY_THREAD;

/** The other person in a message, from my point of view. */
export const peerOf = (message, myId) =>
	message.senderId === myId ? message.receiverId : message.senderId;

const isLocal = (message) => Boolean(message.status);

/**
 * Combine two lists of messages: no duplicates, server order, and messages that
 * haven't been saved yet at the end. The same message can arrive twice, in a
 * page of history and over the socket.
 */
export const mergeMessages = (current, incoming) => {
	const byId = new Map();
	for (const message of [...current, ...incoming]) {
		byId.set(message._id, { ...byId.get(message._id), ...message });
	}
	const all = [...byId.values()];
	const saved = all.filter((m) => !isLocal(m));
	// Ids start with a timestamp, so sorting by id is sorting by time.
	saved.sort((a, b) => (a._id < b._id ? -1 : a._id > b._id ? 1 : 0));
	return [...saved, ...all.filter(isLocal)];
};

const withThread = (state, userId, changes) => ({
	threads: { ...state.threads, [userId]: { ...threadOf(state, userId), ...changes } },
});

const withContact = (state, userId, change) => ({
	contacts: state.contacts.map((c) => (c._id === userId ? { ...c, ...change(c) } : c)),
});

const without = (map, key) => {
	if (!(key in map)) return map;
	const rest = { ...map };
	delete rest[key];
	return rest;
};

export const threadLoading = (state, userId) => withThread(state, userId, { status: "loading" });

export const threadFailed = (state, userId) => withThread(state, userId, { status: "error" });

/**
 * The newest page of a thread arrived. It replaces what was there, because
 * after a dropped connection the old list can have a gap. Kept from before:
 * messages newer than the page (they came in while it loaded) and unsent ones.
 */
export const threadLoaded = (state, userId, { messages, hasMore }) => {
	const newest = messages.at(-1)?._id;
	const kept = threadOf(state, userId).messages.filter(
		(m) => isLocal(m) || !newest || m._id > newest
	);
	return withThread(state, userId, { messages: mergeMessages(messages, kept), hasMore, status: "ready" });
};

/** An older page arrived, from scrolling up. */
export const olderLoaded = (state, userId, { messages, hasMore }) =>
	withThread(state, userId, {
		messages: mergeMessages(messages, threadOf(state, userId).messages),
		hasMore,
	});

/** The connection was down, so any loaded thread may have missed something. */
export const threadsStale = (state) => ({
	threads: Object.fromEntries(
		Object.entries(state.threads).map(([id, thread]) => [id, { ...thread, status: "idle" }])
	),
});

/** A message arrived over the socket, or one of mine was saved. */
export const messageReceived = (state, message, myId) => {
	const peer = peerOf(message, myId);
	const fromPeer = message.senderId === peer;
	const thread = threadOf(state, peer);
	const isNew = !thread.messages.some((m) => m._id === message._id);

	return {
		// A thread that isn't loaded gets this message when it is fetched.
		...(thread.status === "idle"
			? {}
			: withThread(state, peer, { messages: mergeMessages(thread.messages, [message]) })),
		...withContact(state, peer, (contact) => ({
			lastMessage: message,
			unreadCount: (contact.unreadCount ?? 0) + (fromPeer && isNew ? 1 : 0),
		})),
		// Whatever they were typing, or Aria was writing, has now been sent.
		...(fromPeer
			? { typing: without(state.typing, peer), drafts: without(state.drafts, peer) }
			: {}),
	};
};

/** Someone read a thread: either I did (in any tab), or the other person did. */
export const threadRead = (state, { readerId, senderId, readAt }, myId) => {
	const peer = readerId === myId ? senderId : readerId;
	const messages = threadOf(state, peer).messages.map((m) =>
		m.senderId === senderId && !m.readAt && !isLocal(m) ? { ...m, readAt } : m
	);
	return {
		...(state.threads[peer] ? withThread(state, peer, { messages }) : {}),
		...(readerId === myId ? withContact(state, peer, () => ({ unreadCount: 0 })) : {}),
	};
};

/** My message shows up at once, before the server has confirmed it. */
export const messageSending = (state, message) =>
	withThread(state, message.receiverId, {
		messages: mergeMessages(threadOf(state, message.receiverId).messages, [
			{ ...message, status: "sending" },
		]),
	});

export const messageFailed = (state, message) =>
	withThread(state, message.receiverId, {
		messages: threadOf(state, message.receiverId).messages.map((m) =>
			m._id === message._id ? { ...m, status: "failed", error: message.error } : m
		),
	});

/** The server saved it: swap the local copy for the real one. */
export const messageSent = (state, localId, saved, myId) => {
	const { threads } = withThread(state, saved.receiverId, {
		messages: threadOf(state, saved.receiverId).messages.filter((m) => m._id !== localId),
	});
	return { threads, ...messageReceived({ ...state, threads }, saved, myId) };
};

export const typingChanged = (state, userId, isTyping) => ({
	typing: isTyping ? { ...state.typing, [userId]: true } : without(state.typing, userId),
	...(isTyping ? {} : { drafts: without(state.drafts, userId) }),
});

export const draftChanged = (state, userId, text) => ({
	drafts: text ? { ...state.drafts, [userId]: text } : without(state.drafts, userId),
});

/** Most recent conversation first, then everyone else by name. */
export const sortContacts = (contacts) =>
	[...contacts].sort((a, b) => {
		const [timeA, timeB] = [a, b].map((c) => Date.parse(c.lastMessage?.createdAt ?? 0) || 0);
		return timeB - timeA || a.fullName.localeCompare(b.fullName);
	});
