import PropTypes from "prop-types";
import { useSocketContext } from "../../context/SocketContext";
import useConversation from "../../zustand/useConversation";
import Avatar from "../Avatar";


const Conversation = ({ conversation, lastIdx, emoji }) => {
	const { selectedConversation, setSelectedConversation } = useConversation();

	const isSelected = selectedConversation?._id === conversation._id;
	const { onlineUsers } = useSocketContext();
	const isOnline = onlineUsers.includes(conversation._id);

	return (
		<>
			<div
				className={`flex gap-2 items-center hover:bg-sky-500 rounded p-2 py-1 cursor-pointer
				${isSelected ? "bg-sky-500" : ""}
			`}
				onClick={() => setSelectedConversation(conversation)}
			>
				<div className={`avatar ${isOnline ? "online" : ""}`}>
					<Avatar
						src={conversation.profilePic}
						name={conversation.fullName}
						className='w-12 h-12'
					/>
				</div>

				<div className='flex flex-col flex-1'>
					<div className='flex gap-3 justify-between'>
						<p className='font-bold text-gray-200'>{conversation.fullName}</p>
						<span className='text-xl'>{emoji}</span>
					</div>
				</div>
			</div>

			{!lastIdx && <div className='divider my-0 py-0 h-1' />}
		</>
	);
};
Conversation.propTypes = {
	conversation: PropTypes.shape({
		_id: PropTypes.string.isRequired,
		fullName: PropTypes.string.isRequired,
		profilePic: PropTypes.string,
	}).isRequired,
	lastIdx: PropTypes.bool.isRequired,
	emoji: PropTypes.string,
};

export default Conversation;
