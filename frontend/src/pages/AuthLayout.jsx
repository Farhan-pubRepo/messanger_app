import PropTypes from "prop-types";

/** The shared frame of the login and signup screens. */
const AuthLayout = ({ title, children }) => (
	<main className='flex min-h-dvh items-center justify-center bg-base-200 px-4 py-8'>
		<div className='w-full max-w-sm'>
			<div className='mb-6 text-center'>
				<p className='text-lg font-bold text-primary dark:text-base-content'>ChatApp</p>
				<p className='text-sm text-base-content/70'>Real-time chat, with an AI friend built in</p>
			</div>
			<div className='rounded-2xl border border-base-300 bg-base-100 p-6'>
				<h1 className='mb-5 text-2xl font-semibold'>{title}</h1>
				{children}
			</div>
		</div>
	</main>
);

AuthLayout.propTypes = { title: PropTypes.string.isRequired, children: PropTypes.node };

export default AuthLayout;

export const Field = ({ label, ...input }) => (
	<label className='block'>
		<span className='mb-1.5 block text-sm font-medium'>{label}</span>
		<input className='field' {...input} />
	</label>
);

Field.propTypes = { label: PropTypes.string.isRequired };
