import { useEffect } from "react";
import MessageContainer from "../../components/messages/MessageContainer";
import Sidebar from "../../components/sidebar/Sidebar";
import { useSocketContext } from "../../context/SocketContext";
import useChatSync from "../../hooks/useChatSync";
import useChat from "../../zustand/useChat";

const TITLE = document.title;

const Home = () => {
	useChatSync();
	const { isOffline } = useSocketContext();
	const selectedId = useChat((state) => state.selectedId);
	const unread = useChat((state) => state.contacts.reduce((sum, c) => sum + (c.unreadCount ?? 0), 0));

	useEffect(() => {
		document.title = unread > 0 ? `(${unread}) ${TITLE}` : TITLE;
		return () => {
			document.title = TITLE;
		};
	}, [unread]);

	return (
		<div className='flex h-dvh flex-col'>
			{isOffline && (
				<p role='status' className='bg-neutral px-4 py-1.5 text-center text-sm text-white'>
					Connection lost. Reconnecting…
				</p>
			)}
			{/* On a phone there is room for one pane: the list, or the open chat. */}
			<div className='flex min-h-0 flex-1'>
				<Sidebar className={selectedId ? "hidden md:flex" : "flex"} />
				<MessageContainer className={selectedId ? "flex" : "hidden md:flex"} />
			</div>
		</div>
	);
};
export default Home;
