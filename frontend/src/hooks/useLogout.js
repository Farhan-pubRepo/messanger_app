import { useState } from "react";
import toast from "react-hot-toast";
import { useAuthContext } from "../context/AuthContext";
import { api } from "../utils/api";

const useLogout = () => {
	const [loading, setLoading] = useState(false);
	const { setAuthUser } = useAuthContext();

	const logout = async () => {
		setLoading(true);
		try {
			await api("/auth/logout", { method: "POST" });
			setAuthUser(null);
		} catch (error) {
			toast.error(error.message);
			setLoading(false);
		}
	};

	return { loading, logout };
};
export default useLogout;
