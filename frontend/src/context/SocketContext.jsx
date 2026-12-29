/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useState } from "react";
import PropTypes from "prop-types";
import io from "socket.io-client";
import { useAuthContext } from "./AuthContext";

const SocketContext = createContext();

export const useSocketContext = () => useContext(SocketContext);

export const SocketContextProvider = ({ children }) => {
	const [socket, setSocket] = useState(null);
	const [onlineUsers, setOnlineUsers] = useState([]);
	const [isOffline, setIsOffline] = useState(false);
	const { authUser } = useAuthContext();

	useEffect(() => {
		if (!authUser?._id) return;

		// Same origin as the page. The browser sends the httpOnly session cookie
		// with the handshake, and that is how the server knows who this is.
		const s = io();
		s.on("getOnlineUsers", setOnlineUsers);
		s.on("connect", () => setIsOffline(false));
		s.on("disconnect", () => setIsOffline(true));
		s.on("connect_error", () => setIsOffline(true));
		setSocket(s);

		return () => {
			s.off(); // closing on purpose isn't "offline"
			s.close();
			setSocket(null);
			setOnlineUsers([]);
			setIsOffline(false);
		};
		// Depends only on the user id: depending on `socket` here re-triggers the
		// effect that sets it, which spins into an infinite connect/close loop.
	}, [authUser?._id]);

	return (
		<SocketContext.Provider value={{ socket, onlineUsers, isOffline }}>{children}</SocketContext.Provider>
	);
};

SocketContextProvider.propTypes = { children: PropTypes.node };
