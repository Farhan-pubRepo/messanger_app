import PropTypes from "prop-types";
import { formatTime } from "../../utils/formatTime";

const BUBBLE = "w-fit max-w-[min(36rem,82%)] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2";
const THEIRS = "rounded-bl-md bg-base-200";

const Message = ({ message, fromMe, endsGroup, showReceipt, onRetry }) => {
	const failed = message.status === "failed";
	const time = formatTime(message.createdAt);

	let footer = endsGroup ? time : null;
	if (message.status === "sending") footer = "Sending…";
	else if (fromMe && showReceipt && message.readAt) footer = `${time} · Seen`;

	return (
		<div className={`flex flex-col ${fromMe ? "items-end" : "items-start"}`}>
			<span className='sr-only'>{fromMe ? "You said:" : "They said:"}</span>
			<p
				className={`${BUBBLE} ${
					fromMe ? "rounded-br-md bg-primary text-primary-content" : THEIRS
				} ${message.status ? "opacity-70" : ""}`}
			>
				{message.message}
			</p>
			{failed ? (
				<p className='mt-1 px-1 text-xs text-error'>
					Not sent. {message.error}{" "}
					<button type='button' onClick={onRetry} className='font-semibold underline'>
						Try again
					</button>
				</p>
			) : (
				footer && <p className='mt-1 px-1 text-xs text-base-content/70'>{footer}</p>
			)}
		</div>
	);
};

Message.propTypes = {
	message: PropTypes.shape({
		message: PropTypes.string.isRequired,
		createdAt: PropTypes.string.isRequired,
		readAt: PropTypes.string,
		status: PropTypes.oneOf(["sending", "failed"]),
		error: PropTypes.string,
	}).isRequired,
	fromMe: PropTypes.bool.isRequired,
	endsGroup: PropTypes.bool.isRequired,
	showReceipt: PropTypes.bool.isRequired,
	onRetry: PropTypes.func.isRequired,
};

export default Message;

/**
 * Aria's reply while it is being written. Hidden from screen readers, which
 * would otherwise read every partial update; they get the finished message.
 */
export const AIDraft = ({ text }) => (
	<div className='mt-3' aria-hidden='true'>
		<p className={`${BUBBLE} ${THEIRS}`}>{text}</p>
	</div>
);

AIDraft.propTypes = { text: PropTypes.string.isRequired };

export const TypingBubble = ({ name }) => (
	<div className='mt-3'>
		<span className='sr-only'>{name} is typing</span>
		<div className={`${BUBBLE} ${THEIRS} flex h-10 items-center gap-1`} aria-hidden='true'>
			{[0, 1, 2].map((dot) => (
				<span key={dot} className='typing-dot h-2 w-2 rounded-full bg-base-content' />
			))}
		</div>
	</div>
);

TypingBubble.propTypes = { name: PropTypes.string.isRequired };
