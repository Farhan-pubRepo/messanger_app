import ConversationModel from "../models/conversation.model.js";
import ReminderModel from "../models/reminder.model.js";
import { postMessage } from "./chat.service.js";

const TICK_MS = 30 * 1000;
const MAX_PER_TICK = 50;

const sendAsAria = ({ aiUserId, humanId, text }) =>
	postMessage({ senderId: aiUserId, receiverId: humanId, text });

/**
 * Send every reminder that is due. Reminders live in MongoDB, so they survive
 * a server restart; one that came due while the server was down is sent on
 * the first tick after it comes back.
 *
 * Each reminder is claimed with an atomic findOneAndUpdate before it is sent,
 * so overlapping ticks or a second server instance can't send it twice.
 */
export const sendDueReminders = async ({
	Reminder = ReminderModel,
	Conversation = ConversationModel,
	deliver = sendAsAria,
	now = () => new Date(),
} = {}) => {
	let sent = 0;

	for (let i = 0; i < MAX_PER_TICK; i++) {
		const current = now();
		const reminder = await Reminder.findOneAndUpdate(
			{ sentAt: null, remindAt: { $lte: current } },
			{ $set: { sentAt: current } },
			{ sort: { remindAt: 1 }, returnDocument: "after" }
		);
		if (!reminder) break;

		try {
			const conversation = await Conversation.findById(reminder.conversationId);
			if (!conversation) {
				console.log(`Reminder ${reminder._id}: conversation is gone, skipping`);
				continue;
			}
			await deliver({
				aiUserId: reminder.aiUserId,
				humanId: reminder.userId,
				text: `⏰ Reminder: ${reminder.text}`,
			});
			sent++;
		} catch (error) {
			// Release the claim so the next tick tries again.
			console.log(`Reminder ${reminder._id} failed: `, error.message);
			await Reminder.updateOne({ _id: reminder._id }, { $set: { sentAt: null } });
			break;
		}
	}

	return sent;
};

export const startReminderScheduler = () => {
	let running = false;
	const tick = async () => {
		if (running) return;
		running = true;
		try {
			await sendDueReminders();
		} catch (error) {
			console.log("Reminder scheduler error: ", error.message);
		} finally {
			running = false;
		}
	};

	const timer = setInterval(tick, TICK_MS);
	timer.unref();
	tick();
	return () => clearInterval(timer);
};
