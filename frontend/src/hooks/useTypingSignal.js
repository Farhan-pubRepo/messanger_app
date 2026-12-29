import { useCallback, useEffect, useRef } from "react";
import { useSocketContext } from "../context/SocketContext";

const REPEAT_MS = 2500; // the other side forgets after 5 seconds
const IDLE_MS = 3000;

/** Tells the other person when I'm typing, without an event per keystroke. */
const useTypingSignal = (userId) => {
	const { socket } = useSocketContext();
	const lastSent = useRef(0);
	const idleTimer = useRef(null);

	const stop = useCallback(() => {
		clearTimeout(idleTimer.current);
		if (lastSent.current === 0) return;
		lastSent.current = 0;
		socket?.emit("typing", { to: userId, isTyping: false });
	}, [socket, userId]);

	const signal = () => {
		clearTimeout(idleTimer.current);
		idleTimer.current = setTimeout(stop, IDLE_MS);
		if (Date.now() - lastSent.current < REPEAT_MS) return;
		lastSent.current = Date.now();
		socket?.emit("typing", { to: userId, isTyping: true });
	};

	// Switching to another chat means I stopped typing in this one.
	useEffect(() => stop, [stop]);

	return { signal, stop };
};

export default useTypingSignal;
