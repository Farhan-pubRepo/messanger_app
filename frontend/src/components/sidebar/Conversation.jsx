import PropTypes from "prop-types";
import { useAuthContext } from "../../context/AuthContext";
import { useSocketContext } from "../../context/SocketContext";
import { formatWhen } from "../../utils/formatTime";
import useChat from "../../zustand/useChat";
import AITag from "../AITag";
import Avatar from "../Avatar";

const Conversation = ({ contact }) => {
	const { authUser } = useAuthContext();
	const { onlineUsers } = useSocketContext();
	const isSelected = useChat((state) => state.selectedId === contact._id);
	const isTyping = useChat((state) => Boolean(state.typing[contact._id]));
	const select = useChat((state) => state.select);

	const { lastMessage, unreadCount } = contact;
	const isUnread = unreadCount > 0 && !isSelected;
	const isOnline = onlineUsers.includes(contact._id);

	let preview = contact.isAI ? "Say hi to your AI friend" : `@${contact.username}`;
	if (lastMessage) {
		preview = `${lastMessage.senderId === authUser._id ? "You: " : ""}${lastMessage.message}`;
	}

	return (
		<button
			type='button'
			onClick={() => select(contact._id)}
			aria-current={isSelected ? "true" : undefined}
			className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors ${
				isSelected ? "bg-base-300/70" : "hover:bg-base-200"
			}`}
		>
			<Avatar src={contact.profilePic} name={contact.fullName} isOnline={isOnline} />
			<span className='min-w-0 flex-1'>
				<span className='flex items-baseline gap-2'>
					<span className={`truncate ${isUnread ? "font-bold" : "font-medium"}`}>{contact.fullName}</span>
					{contact.isAI && <AITag />}
					{isOnline && <span className='sr-only'>online</span>}
					{lastMessage && (
						<span className='ml-auto shrink-0 text-xs text-base-content/70'>
							{formatWhen(lastMessage.createdAt)}
						</span>
					)}
				</span>
				<span className='flex items-center gap-2'>
					<span
						className={`min-w-0 flex-1 truncate text-sm ${
							isTyping ? "text-primary dark:text-base-content" : isUnread ? "" : "text-base-content/70"
						}`}
					>
						{isTyping ? "typing…" : preview}
					</span>
					{isUnread && (
						<span className='grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-content'>
							{unreadCount > 99 ? "99+" : unreadCount}
							<span className='sr-only'> unread</span>
						</span>
					)}
				</span>
			</span>
		</button>
	);
};

Conversation.propTypes = {
	contact: PropTypes.shape({
		_id: PropTypes.string.isRequired,
		fullName: PropTypes.string.isRequired,
		username: PropTypes.string.isRequired,
		profilePic: PropTypes.string,
		isAI: PropTypes.bool,
		unreadCount: PropTypes.number,
		lastMessage: PropTypes.shape({
			message: PropTypes.string,
			senderId: PropTypes.string,
			createdAt: PropTypes.string,
		}),
	}).isRequired,
};

export default Conversation;
