/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import PropTypes from "prop-types";
import toast from "react-hot-toast";
import { setSessionExpiredHandler } from "../utils/api";
import useChat from "../zustand/useChat";

const STORAGE_KEY = "chat-user";

const AuthContext = createContext();

export const useAuthContext = () => useContext(AuthContext);

export const AuthContextProvider = ({ children }) => {
	const [authUser, setUser] = useState(() => JSON.parse(localStorage.getItem(STORAGE_KEY)) || null);

	const setAuthUser = useCallback((user) => {
		if (user) localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
		else localStorage.removeItem(STORAGE_KEY);
		// Nothing from the last account may show up in the next one.
		useChat.getState().reset();
		setUser(user);
	}, []);

	// The saved profile outlives the session cookie. When the server says the
	// session is over, go back to the login screen instead of failing forever.
	useEffect(() => {
		setSessionExpiredHandler(() => {
			setAuthUser(null);
			toast("Please log in again", { id: "session-expired" });
		});
	}, [setAuthUser]);

	return <AuthContext.Provider value={{ authUser, setAuthUser }}>{children}</AuthContext.Provider>;
};

AuthContextProvider.propTypes = { children: PropTypes.node };
