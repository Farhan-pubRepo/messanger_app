import { IoClose, IoSearchSharp } from "react-icons/io5";
import { sortContacts } from "../../utils/chatState";
import { matchesSearch } from "../../utils/searchConversations";
import useChat from "../../zustand/useChat";

/**
 * Filters the sidebar as you type. Pressing Enter opens the first match, so
 * the keyboard path still works without touching the mouse.
 */
const SearchInput = () => {
	const { search, setSearch, select } = useChat();

	const handleSubmit = (e) => {
		e.preventDefault();
		if (!search.trim()) return;
		const first = sortContacts(useChat.getState().contacts).find((c) => matchesSearch(c, search));
		if (first) {
			select(first._id);
			setSearch("");
		}
	};

	return (
		<form onSubmit={handleSubmit} role='search' className='relative mx-4 mb-2'>
			<IoSearchSharp className='pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base-content/60' />
			<input
				type='text'
				placeholder='Search people'
				className='field bg-base-200 pl-10 pr-10'
				value={search}
				onChange={(e) => setSearch(e.target.value)}
				aria-label='Search people'
			/>
			{search && (
				<button
					type='button'
					onClick={() => setSearch("")}
					className='icon-button absolute right-1 top-1/2 h-9 w-9 -translate-y-1/2 text-lg'
					aria-label='Clear search'
				>
					<IoClose />
				</button>
			)}
		</form>
	);
};
export default SearchInput;
