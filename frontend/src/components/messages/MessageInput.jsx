import { useLayoutEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { BsSend } from "react-icons/bs";
import useSendMessage from "../../hooks/useSendMessage";
import useTypingSignal from "../../hooks/useTypingSignal";

// Same limit as the server (backend/utils/validate.js).
const MAX_LENGTH = 2000;

const MessageInput = ({ contact }) => {
	const [text, setText] = useState("");
	const { send } = useSendMessage();
	const typing = useTypingSignal(contact._id);
	const inputRef = useRef(null);

	// Grow with the text, up to the max height set in the class list.
	useLayoutEffect(() => {
		const input = inputRef.current;
		input.style.height = "auto";
		input.style.height = `${input.scrollHeight}px`;
	}, [text]);

	const handleSubmit = (e) => {
		e.preventDefault();
		if (!text.trim()) return;
		typing.stop();
		send(contact._id, text.trim());
		setText("");
		inputRef.current.focus();
	};

	const handleKeyDown = (e) => {
		// Shift+Enter adds a line. While composing (Japanese, Chinese and others),
		// Enter picks a word and must not send.
		if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) handleSubmit(e);
	};

	const handleChange = (e) => {
		setText(e.target.value);
		if (e.target.value.trim()) typing.signal();
		else typing.stop();
	};

	const left = MAX_LENGTH - text.length;

	return (
		<form className='border-t border-base-300 px-3 py-3 md:px-5' onSubmit={handleSubmit}>
			<div className='flex items-end gap-2'>
				<textarea
					ref={inputRef}
					rows={1}
					className='field h-auto max-h-40 min-h-11 flex-1 resize-none bg-base-200 py-2.5 leading-6'
					placeholder={`Message ${contact.fullName}`}
					aria-label={`Message ${contact.fullName}`}
					value={text}
					maxLength={MAX_LENGTH}
					onChange={handleChange}
					onKeyDown={handleKeyDown}
				/>
				<button
					type='submit'
					disabled={!text.trim()}
					className='grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-lg text-primary-content transition-opacity disabled:opacity-40'
					aria-label='Send'
				>
					<BsSend />
				</button>
			</div>
			{left <= 200 && (
				<p className='mt-1 text-xs text-base-content/70' role='status'>
					{left} characters left
				</p>
			)}
		</form>
	);
};

MessageInput.propTypes = {
	contact: PropTypes.shape({
		_id: PropTypes.string.isRequired,
		fullName: PropTypes.string.isRequired,
	}).isRequired,
};

export default MessageInput;
