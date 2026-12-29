import { Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { useAuthContext } from "./context/AuthContext";
import Home from "./pages/home/Home";
import Login from "./pages/login/Login";
import SignUp from "./pages/signup/SignUp";

function App() {
	const { authUser } = useAuthContext();
	return (
		<>
			<Routes>
				<Route path='/' element={authUser ? <Home /> : <Navigate to='/login' />} />
				<Route path='/login' element={authUser ? <Navigate to='/' /> : <Login />} />
				<Route path='/signup' element={authUser ? <Navigate to='/' /> : <SignUp />} />
				<Route path='*' element={<Navigate to='/' />} />
			</Routes>
			<Toaster />
		</>
	);
}

export default App;
