import { BiLogOut } from "react-icons/bi";
import useLogout from "../../hooks/useLogout";

const LogoutButton = () => {
	const { loading, logout } = useLogout();

	return (
		<button type='button' className='icon-button' onClick={logout} disabled={loading} aria-label='Log out' title='Log out'>
			{loading ? <span className='loading loading-spinner loading-sm' /> : <BiLogOut />}
		</button>
	);
};
export default LogoutButton;
