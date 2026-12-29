import { create } from "zustand";
import * as chat from "../utils/chatState";

const initial = {
	contacts: [],
	contactsStatus: "loading", // loading | ready | error
	selectedId: null,
	threads: {},
	typing: {}, // userId -> true
	drafts: {}, // userId -> what Aria has written so far
	// Lives here so the input and the list can share it: the input writes,
	// the list filters on it as you type.
	search: "",
};

/** All chat data. The rules for changing it are in utils/chatState.js. */
const useChat = create((set) => {
	// Turns a chatState function into an action: (state, ...args) => changes.
	const action = (change) => (...args) => set((state) => change(state, ...args));

	return {
		...initial,
		reset: () => set(initial),
		setContacts: (contacts) => set({ contacts, contactsStatus: "ready" }),
		contactsFailed: () => set({ contactsStatus: "error" }),
		select: (selectedId) => set({ selectedId }),
		setSearch: (search) => set({ search }),
		threadLoading: action(chat.threadLoading),
		threadLoaded: action(chat.threadLoaded),
		threadFailed: action(chat.threadFailed),
		olderLoaded: action(chat.olderLoaded),
		threadsStale: action(chat.threadsStale),
		messageReceived: action(chat.messageReceived),
		messageSending: action(chat.messageSending),
		messageSent: action(chat.messageSent),
		messageFailed: action(chat.messageFailed),
		threadRead: action(chat.threadRead),
		typingChanged: action(chat.typingChanged),
		draftChanged: action(chat.draftChanged),
	};
});

export default useChat;
