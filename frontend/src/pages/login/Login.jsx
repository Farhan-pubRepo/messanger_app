import { useState } from "react";
import { Link } from "react-router-dom";
import useLogin from "../../hooks/useLogin";
import AuthLayout, { Field } from "../AuthLayout";

// Seeded by backend/seeds/createDemoUser.js.
const DEMO_USERNAME = "demo";
const DEMO_PASSWORD = "demo1234";

const Login = () => {
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");

	const { loading, login } = useLogin();

	const handleSubmit = async (e) => {
		e.preventDefault();
		await login(username, password);
	};

	// Lets a visitor look around without creating an account first.
	const handleDemo = () => login(DEMO_USERNAME, DEMO_PASSWORD);

	return (
		<AuthLayout title='Log in'>
			<form onSubmit={handleSubmit} className='space-y-4'>
				<Field
					label='Username'
					autoComplete='username'
					autoCapitalize='none'
					value={username}
					onChange={(e) => setUsername(e.target.value)}
				/>
				<Field
					label='Password'
					type='password'
					autoComplete='current-password'
					value={password}
					onChange={(e) => setPassword(e.target.value)}
				/>
				<button className='btn btn-primary w-full text-base' disabled={loading}>
					{loading ? <span className='loading loading-spinner' /> : "Log in"}
				</button>
			</form>

			<button
				type='button'
				onClick={handleDemo}
				disabled={loading}
				className='btn btn-outline mt-3 w-full border-base-300 text-base'
			>
				Try the demo, no signup
			</button>

			<p className='mt-5 text-center text-sm text-base-content/70'>
				New here?{" "}
				<Link to='/signup' className='font-medium text-base-content underline'>
					Create an account
				</Link>
			</p>
		</AuthLayout>
	);
};
export default Login;
