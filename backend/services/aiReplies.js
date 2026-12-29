import Message from "../models/message.model.js";
import { emitToUser } from "../socket/socket.js";
import { generateAIReply, unavailableReason } from "./ai.service.js";
import { markRead, postMessage } from "./chat.service.js";

// The client hides "typing" after 5 seconds without news, so a crashed server
// can't leave it on screen. Repeating it keeps it alive through a slow reply.
const TYPING_HEARTBEAT_MS = 3000;
// Models can stream far faster than anyone reads. Send at most this often.
const DRAFT_INTERVAL_MS = 60;

const FAILED_REPLY = "Something went wrong on my end — try me again in a sec.";

/**
 * Send the reply so far to the user as it is written. Each update carries the
 * whole text, so one that goes missing (a reconnect, a tab opened halfway
 * through) is repaired by the next.
 */
export const createDraftStream = (send, intervalMs = DRAFT_INTERVAL_MS) => {
	let latest = "";
	let sent = "";
	let timer = null;

	const flush = () => {
		timer = null;
		if (latest === sent) return;
		sent = latest;
		send(latest);
	};

	return {
		update(text) {
			latest = text;
			timer ??= setTimeout(flush, intervalMs);
		},
		stop() {
			clearTimeout(timer);
			timer = null;
		},
	};
};

const replyOnce = async ({ conversationId, aiUserId, humanId, unanswered }) => {
	const typing = (isTyping) => emitToUser(humanId, "typing", { from: aiUserId, isTyping });
	const draft = createDraftStream((text) => emitToUser(humanId, "aiDraft", { from: aiUserId, text }));

	typing(true);
	const heartbeat = setInterval(() => typing(true), TYPING_HEARTBEAT_MS);

	let text;
	try {
		text =
			(await unavailableReason()) ??
			(await generateAIReply({
				conversationId,
				aiUserId,
				humanId,
				unanswered,
				onText: draft.update,
			}));
	} catch (error) {
		console.log("Error generating AI reply: ", error.message);
		text = FAILED_REPLY;
	} finally {
		clearInterval(heartbeat);
		draft.stop();
	}

	try {
		// The finished message replaces the draft on the client.
		await postMessage({ senderId: aiUserId, receiverId: humanId, text });
	} finally {
		typing(false);
	}
};

// conversationId -> { again }, for conversations with a reply being written.
const active = new Map();

/**
 * Answer whatever the user has sent Aria that she hasn't answered yet.
 *
 * Only one reply per conversation is written at a time. Messages sent while she
 * is busy are picked up together afterwards, so three quick messages get one
 * answer that covers all three instead of three replies racing each other.
 *
 * Runs after the HTTP response has gone out, so it must never throw.
 */
export const queueAIReply = async ({ conversationId, aiUserId, humanId }) => {
	const id = String(conversationId);
	const running = active.get(id);
	if (running) {
		running.again = true;
		return;
	}

	const state = { again: false };
	active.set(id, state);
	try {
		do {
			state.again = false;
			const unanswered = await Message.find({ conversationId, senderId: humanId, readAt: null })
				.sort({ _id: 1 })
				.select("_id")
				.lean();
			if (unanswered.length === 0) continue;

			await markRead({ readerId: aiUserId, senderId: humanId, upTo: unanswered.at(-1)._id });
			await replyOnce({
				conversationId,
				aiUserId,
				humanId,
				unanswered: unanswered.map((m) => String(m._id)),
			});
		} while (state.again);
	} catch (error) {
		console.log("Error in AI reply queue: ", error.message);
	} finally {
		active.delete(id);
	}
};
