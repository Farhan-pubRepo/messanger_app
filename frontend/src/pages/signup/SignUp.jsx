import { useState } from "react";
import { Link } from "react-router-dom";
import useSignup from "../../hooks/useSignup";
import AuthLayout, { Field } from "../AuthLayout";
import GenderCheckbox from "./GenderCheckbox";

const SignUp = () => {
	const [inputs, setInputs] = useState({
		fullName: "",
		username: "",
		password: "",
		confirmPassword: "",
		gender: "",
	});

	const { loading, signup } = useSignup();

	const field = (name) => ({
		value: inputs[name],
		onChange: (e) => setInputs({ ...inputs, [name]: e.target.value }),
	});

	const handleSubmit = async (e) => {
		e.preventDefault();
		await signup(inputs);
	};

	return (
		<AuthLayout title='Create an account'>
			<form onSubmit={handleSubmit} className='space-y-4'>
				<Field label='Full name' autoComplete='name' maxLength={60} {...field("fullName")} />
				<Field label='Username' autoComplete='username' autoCapitalize='none' maxLength={30} {...field("username")} />
				<Field label='Password' type='password' autoComplete='new-password' {...field("password")} />
				<Field label='Confirm password' type='password' autoComplete='new-password' {...field("confirmPassword")} />
				<GenderCheckbox
					selectedGender={inputs.gender}
					onCheckboxChange={(gender) => setInputs({ ...inputs, gender })}
				/>
				<button className='btn btn-primary w-full text-base' disabled={loading}>
					{loading ? <span className='loading loading-spinner' /> : "Sign up"}
				</button>
			</form>

			<p className='mt-5 text-center text-sm text-base-content/70'>
				Already have an account?{" "}
				<Link to='/login' className='font-medium text-base-content underline'>
					Log in
				</Link>
			</p>
		</AuthLayout>
	);
};
export default SignUp;
