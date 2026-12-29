import PropTypes from "prop-types";
import { IoArrowBack, IoChatbubblesOutline } from "react-icons/io5";
import { useSocketContext } from "../../context/SocketContext";
import useChat from "../../zustand/useChat";
import AITag from "../AITag";
import Avatar from "../Avatar";
import MessageInput from "./MessageInput";
import Messages from "./Messages";

const MessageContainer = ({ className = "" }) => {
	const contact = useChat((state) => state.contacts.find((c) => c._id === state.selectedId));

	return (
		<main className={`${className} min-w-0 flex-1 flex-col`}>
			{contact ? (
				<>
					<ChatHeader contact={contact} />
					{/* Keyed by person, so scroll position and unsent text never carry over. */}
					<Messages key={`messages-${contact._id}`} contact={contact} />
					<MessageInput key={`input-${contact._id}`} contact={contact} />
				</>
			) : (
				<NoChatSelected />
			)}
		</main>
	);
};

MessageContainer.propTypes = { className: PropTypes.string };

export default MessageContainer;

const ChatHeader = ({ contact }) => {
	const { onlineUsers } = useSocketContext();
	const isTyping = useChat((state) => Boolean(state.typing[contact._id]));
	const select = useChat((state) => state.select);
	const isOnline = onlineUsers.includes(contact._id);

	let status = isOnline ? "Online" : "Offline";
	if (contact.isAI) status = "Can search this chat and set reminders";
	if (isTyping) status = "typing…";

	return (
		<header className='flex items-center gap-3 border-b border-base-300 px-3 py-2.5 md:px-5'>
			<button
				type='button'
				className='icon-button -mr-1 md:hidden'
				onClick={() => select(null)}
				aria-label='Back to conversations'
			>
				<IoArrowBack />
			</button>
			<Avatar src={contact.profilePic} name={contact.fullName} isOnline={isOnline} className='h-10 w-10 text-sm' />
			<div className='min-w-0 leading-tight'>
				<h1 className='flex items-center gap-2 font-semibold'>
					<span className='truncate'>{contact.fullName}</span>
					{contact.isAI && <AITag />}
				</h1>
				<p className='truncate text-sm text-base-content/70'>{status}</p>
			</div>
		</header>
	);
};

ChatHeader.propTypes = {
	contact: PropTypes.shape({
		_id: PropTypes.string.isRequired,
		fullName: PropTypes.string.isRequired,
		profilePic: PropTypes.string,
		isAI: PropTypes.bool,
	}).isRequired,
};

const NoChatSelected = () => (
	<div className='m-auto max-w-xs px-4 text-center text-base-content/70'>
		<IoChatbubblesOutline className='mx-auto mb-3 text-4xl' aria-hidden='true' />
		<p>Pick a conversation to start messaging.</p>
	</div>
);
