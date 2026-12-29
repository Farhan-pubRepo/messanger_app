const MessageSkeleton = () => (
	<div role='status' aria-label='Loading messages' className='flex flex-col gap-3'>
		<div className='skeleton h-10 w-48 rounded-2xl' />
		<div className='skeleton h-10 w-64 self-end rounded-2xl' />
		<div className='skeleton h-10 w-40 rounded-2xl' />
	</div>
);
export default MessageSkeleton;
