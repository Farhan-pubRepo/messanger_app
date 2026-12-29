import { useState } from "react";
import toast from "react-hot-toast";
import { useAuthContext } from "../context/AuthContext";
import { api } from "../utils/api";

const useLogin = () => {
	const [loading, setLoading] = useState(false);
	const { setAuthUser } = useAuthContext();

	const login = async (username, password) => {
		if (!username || !password) {
			toast.error("Please fill in all fields");
			return;
		}
		setLoading(true);
		try {
			setAuthUser(await api("/auth/login", { method: "POST", body: { username, password } }));
		} catch (error) {
			toast.error(error.message);
		} finally {
			setLoading(false);
		}
	};

	return { loading, login };
};
export default useLogin;
