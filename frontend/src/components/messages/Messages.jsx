import { useEffect, useLayoutEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { IoArrowDown } from "react-icons/io5";
import { useAuthContext } from "../../context/AuthContext";
import useSendMessage from "../../hooks/useSendMessage";
import useThread from "../../hooks/useThread";
import { formatDay } from "../../utils/formatTime";
import { layoutMessages } from "../../utils/messageList";
import useChat from "../../zustand/useChat";
import MessageSkeleton from "../skeletons/MessageSkeleton";
import Message, { AIDraft, TypingBubble } from "./Message";

const NEAR_EDGE_PX = 120;

const Messages = ({ contact }) => {
	const { authUser } = useAuthContext();
	const { messages, status, hasMore, load, loadOlder, loadingOlder } = useThread(contact._id);
	const isTyping = useChat((state) => Boolean(state.typing[contact._id]));
	const draft = useChat((state) => state.drafts[contact._id]);
	const { retry } = useSendMessage();

	const listRef = useRef(null);
	const stickToBottom = useRef(true);
	const before = useRef({ firstId: undefined, lastId: undefined, height: 0 });
	const [showJump, setShowJump] = useState(false);

	const scrollToBottom = () => {
		const list = listRef.current;
		list.scrollTop = list.scrollHeight;
	};

	// Before the browser paints, so the list never visibly jumps.
	useLayoutEffect(() => {
		const list = listRef.current;
		const { firstId, lastId, height } = before.current;
		const [first, last] = [messages[0], messages.at(-1)];

		const addedAbove = firstId && first?._id !== firstId && last?._id === lastId;
		const iJustSent = last && last._id !== lastId && last.senderId === authUser._id;

		if (addedAbove) {
			// Older messages went in on top: keep what I was reading where it was.
			list.scrollTop += list.scrollHeight - height;
		} else if (stickToBottom.current || iJustSent) {
			scrollToBottom();
		}
		before.current = { firstId: first?._id, lastId: last?._id, height: list.scrollHeight };
	}, [messages, draft, isTyping, authUser._id]);

	// On a tall screen one page may not fill the list, and a list that can't
	// scroll would never ask for the rest.
	useEffect(() => {
		const list = listRef.current;
		if (hasMore && list.scrollHeight <= list.clientHeight) loadOlder();
		// Only when the list changes: retrying on every render would hammer the
		// server if a page keeps failing.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [messages, hasMore]);

	const handleScroll = () => {
		const list = listRef.current;
		const fromBottom = list.scrollHeight - list.scrollTop - list.clientHeight;
		stickToBottom.current = fromBottom < NEAR_EDGE_PX;
		setShowJump(!stickToBottom.current);
		if (list.scrollTop < NEAR_EDGE_PX) loadOlder();
	};

	const isEmpty = messages.length === 0;
	const lastMineId = messages.findLast((m) => m.senderId === authUser._id)?._id;

	return (
		<div className='relative min-h-0 flex-1'>
			<div
				ref={listRef}
				onScroll={handleScroll}
				// Focusable so the history can be scrolled with the keyboard.
				tabIndex={0}
				role='log'
				aria-label={`Messages with ${contact.fullName}`}
				className='flex h-full flex-col overflow-y-auto overscroll-contain px-3 py-4 focus-visible:-outline-offset-2 md:px-5'
			>
				{/* Pushes a short conversation down to sit just above the input. */}
				<div className='mt-auto' />

				{hasMore && (
					<div className='flex h-8 shrink-0 items-center justify-center'>
						{loadingOlder && (
							<span className='loading loading-spinner loading-sm' aria-label='Loading older messages' />
						)}
					</div>
				)}
				{isEmpty && (status === "loading" || status === "idle") && <MessageSkeleton />}
				{isEmpty && status === "error" && (
					<div className='m-auto text-center text-base-content/70'>
						<p>{"Couldn't load this conversation."}</p>
						<button type='button' className='btn btn-sm mt-3' onClick={load}>
							Try again
						</button>
					</div>
				)}
				{isEmpty && status === "ready" && !isTyping && <EmptyThread contact={contact} />}

				{layoutMessages(messages).map(({ message, startsDay, startsGroup, endsGroup }) => (
					<div key={message._id} className={startsGroup ? "mt-3" : "mt-0.5"}>
						{startsDay && (
							<p className='mb-3 mt-2 text-center text-xs font-medium text-base-content/70'>
								{formatDay(message.createdAt)}
							</p>
						)}
						<Message
							message={message}
							fromMe={message.senderId === authUser._id}
							endsGroup={endsGroup}
							showReceipt={message._id === lastMineId}
							onRetry={() => retry(message)}
						/>
					</div>
				))}

				{draft ? <AIDraft text={draft} /> : isTyping && <TypingBubble name={contact.fullName} />}
			</div>

			{showJump && (
				<button
					type='button'
					onClick={scrollToBottom}
					className='absolute bottom-3 left-1/2 grid h-10 w-10 -translate-x-1/2 place-items-center rounded-full border border-base-300 bg-base-100 text-lg shadow-md hover:bg-base-200'
					aria-label='Jump to the latest message'
				>
					<IoArrowDown />
				</button>
			)}
		</div>
	);
};

Messages.propTypes = {
	contact: PropTypes.shape({
		_id: PropTypes.string.isRequired,
		fullName: PropTypes.string.isRequired,
		isAI: PropTypes.bool,
	}).isRequired,
};

export default Messages;

// The reminder shows off what Aria can do beyond chatting.
const STARTERS = ["Remind me to stretch in 2 minutes", "What day is it today?", "I had a long day"];

const EmptyThread = ({ contact }) => {
	const { send } = useSendMessage();
	return (
		<div className='m-auto max-w-sm text-center text-base-content/70'>
			<p>{contact.isAI ? `Start talking to ${contact.fullName}, or try one of these.` : `Say hi to ${contact.fullName}.`}</p>
			{contact.isAI && (
				<div className='mt-4 flex flex-col items-center gap-2'>
					{STARTERS.map((text) => (
						<button
							key={text}
							type='button'
							onClick={() => send(contact._id, text)}
							className='rounded-full border border-base-300 px-4 py-2 text-sm text-base-content hover:bg-base-200'
						>
							{text}
						</button>
					))}
				</div>
			)}
		</div>
	);
};

EmptyThread.propTypes = Messages.propTypes;
