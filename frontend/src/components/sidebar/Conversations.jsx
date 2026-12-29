import { loadContacts } from "../../hooks/useChatSync";
import { sortContacts } from "../../utils/chatState";
import { matchesSearch } from "../../utils/searchConversations";
import useChat from "../../zustand/useChat";
import Conversation from "./Conversation";

const Conversations = () => {
	const { contacts, contactsStatus, search } = useChat();
	const visible = sortContacts(contacts).filter((c) => matchesSearch(c, search));

	if (contactsStatus === "loading") {
		return <span className='loading loading-spinner mx-auto mt-8' aria-label='Loading conversations' />;
	}
	if (contactsStatus === "error") {
		return (
			<div className='px-6 py-10 text-center text-base-content/70'>
				<p>{"Couldn't load your conversations."}</p>
				<button type='button' className='btn btn-sm mt-3' onClick={loadContacts}>
					Try again
				</button>
			</div>
		);
	}
	if (visible.length === 0) {
		return (
			<p className='px-6 py-10 text-center text-base-content/70'>
				{search.trim() ? `No one matches “${search.trim()}”` : "No one else has joined yet."}
			</p>
		);
	}
	return (
		<ul className='min-h-0 flex-1 overflow-y-auto px-2 pb-4'>
			{visible.map((contact) => (
				<li key={contact._id}>
					<Conversation contact={contact} />
				</li>
			))}
		</ul>
	);
};
export default Conversations;
