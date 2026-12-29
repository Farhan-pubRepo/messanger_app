import PropTypes from "prop-types";
import { useAuthContext } from "../../context/AuthContext";
import Avatar from "../Avatar";
import Conversations from "./Conversations";
import LogoutButton from "./LogoutButton";
import SearchInput from "./SearchInput";

const Sidebar = ({ className = "" }) => {
	const { authUser } = useAuthContext();
	return (
		<aside className={`${className} w-full flex-col border-r border-base-300 md:w-80 lg:w-96`}>
			<header className='flex items-center gap-3 px-4 pb-3 pt-4'>
				<Avatar src={authUser.profilePic} name={authUser.fullName} className='h-9 w-9 text-xs' />
				<div className='min-w-0 flex-1 leading-tight'>
					<p className='truncate font-semibold'>{authUser.fullName}</p>
					<p className='truncate text-sm text-base-content/70'>@{authUser.username}</p>
				</div>
				<LogoutButton />
			</header>
			<SearchInput />
			<Conversations />
		</aside>
	);
};

Sidebar.propTypes = { className: PropTypes.string };

export default Sidebar;
