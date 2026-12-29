import MessageModel from "../models/message.model.js";
import ReminderModel from "../models/reminder.model.js";

/**
 * Tools Aria can call while writing a reply.
 *
 * Each tool is defined once here, in plain JSON Schema, and converted to the
 * shape each provider expects (see toAnthropicTools / toOllamaTools). The
 * executor is provider-agnostic too: it takes the tool name and parsed input
 * and returns a string the model reads as the tool result.
 *
 * Tool errors are returned as results, never thrown, so the model can see what
 * went wrong and try again or explain it to the user.
 */

export const APP_TIMEZONE = process.env.APP_TIMEZONE || "America/Los_Angeles";

const SEARCH_RESULT_LIMIT = 5;
const MAX_REMINDER_DELAY_MS = 365 * 24 * 60 * 60 * 1000;

export const TOOL_DEFINITIONS = [
	{
		name: "get_current_time",
		description:
			"Get the current date and time in the user's time zone. Call this before setting a reminder for a clock time or a day (\"at 6pm\", \"tomorrow morning\"), so you know what today is.",
		parameters: {
			type: "object",
			properties: {},
			additionalProperties: false,
		},
	},
	{
		name: "search_past_messages",
		description:
			"Search earlier messages in this conversation by keyword. You only see the most recent messages directly, so use this when the user refers to something they told you before (\"remember when I said...\", \"what was the name of that book?\") and it isn't in front of you.",
		parameters: {
			type: "object",
			properties: {
				query: {
					type: "string",
					description: "A word or short phrase to look for, e.g. \"interview\" or \"birthday\".",
				},
			},
			required: ["query"],
			additionalProperties: false,
		},
	},
	{
		name: "set_reminder",
		description:
			"Schedule a reminder that you will send the user as a chat message later. Use it when the user asks to be reminded of something. Give either delay_minutes (for \"in 20 minutes\", \"in 2 hours\") or remind_at (for a clock time or date). After it succeeds, confirm the time to the user in your reply.",
		parameters: {
			type: "object",
			properties: {
				text: {
					type: "string",
					description: "What to remind the user about, written as the message you will send them.",
				},
				delay_minutes: {
					type: "number",
					description: "Minutes from now. Use this for relative times.",
				},
				remind_at: {
					type: "string",
					description:
						"An ISO 8601 date-time with a UTC offset, e.g. 2026-12-22T18:00:00-08:00. Use this for clock times; call get_current_time first.",
				},
			},
			required: ["text"],
			additionalProperties: false,
		},
	},
];

export const toAnthropicTools = (defs = TOOL_DEFINITIONS) =>
	defs.map(({ name, description, parameters }) => ({
		name,
		description,
		input_schema: parameters,
	}));

export const toOllamaTools = (defs = TOOL_DEFINITIONS) =>
	defs.map(({ name, description, parameters }) => ({
		type: "function",
		function: { name, description, parameters },
	}));

/** "Monday, December 21, 2026 at 7:05 PM PST" in the app's time zone. */
export const formatInTimezone = (date, timeZone = APP_TIMEZONE) =>
	date.toLocaleString("en-US", {
		timeZone,
		weekday: "long",
		year: "numeric",
		month: "long",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
		timeZoneName: "short",
	});

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const result = (data) => JSON.stringify(data);

/**
 * Build an executor bound to one conversation.
 *
 * ctx:  { conversation, aiUserId, humanId }
 * deps: models and clock, injectable so the tools can be unit tested without
 *       a database.
 */
export const createToolExecutor = (
	ctx,
	{ Message = MessageModel, Reminder = ReminderModel, now = () => new Date() } = {}
) => {
	const handlers = {
		get_current_time: async () => {
			const current = now();
			return result({
				now: formatInTimezone(current),
				iso_utc: current.toISOString(),
				time_zone: APP_TIMEZONE,
			});
		},

		search_past_messages: async ({ query } = {}) => {
			if (typeof query !== "string" || !query.trim()) {
				return result({ error: "query must be a non-empty string" });
			}

			const matches = await Message.find({
				_id: { $in: ctx.conversation.messages },
				message: { $regex: escapeRegex(query.trim()), $options: "i" },
			})
				.sort({ createdAt: -1 })
				.limit(SEARCH_RESULT_LIMIT)
				.lean();

			return result({
				query,
				count: matches.length,
				messages: matches.map((m) => ({
					from: String(m.senderId) === String(ctx.aiUserId) ? "you (Aria)" : "user",
					sent: formatInTimezone(new Date(m.createdAt)),
					text: m.message,
				})),
			});
		},

		set_reminder: async ({ text, delay_minutes, remind_at } = {}) => {
			if (typeof text !== "string" || !text.trim()) {
				return result({ error: "text must be a non-empty string" });
			}
			if (text.length > 500) {
				return result({ error: "text must be 500 characters or fewer" });
			}

			const current = now();
			let when;
			if (typeof delay_minutes === "number" && Number.isFinite(delay_minutes)) {
				when = new Date(current.getTime() + delay_minutes * 60 * 1000);
			} else if (typeof remind_at === "string" && remind_at.trim()) {
				when = new Date(remind_at);
				if (Number.isNaN(when.getTime())) {
					return result({
						error: `remind_at "${remind_at}" is not a valid ISO 8601 date-time`,
					});
				}
			} else {
				return result({ error: "give either delay_minutes or remind_at" });
			}

			if (when.getTime() <= current.getTime()) {
				return result({
					error: `that time is in the past (it is now ${formatInTimezone(current)})`,
				});
			}
			if (when.getTime() - current.getTime() > MAX_REMINDER_DELAY_MS) {
				return result({ error: "reminders can be at most one year ahead" });
			}

			const reminder = await Reminder.create({
				userId: ctx.humanId,
				aiUserId: ctx.aiUserId,
				conversationId: ctx.conversation._id,
				text: text.trim(),
				remindAt: when,
			});

			return result({
				ok: true,
				reminder_id: String(reminder._id),
				will_send_at: formatInTimezone(when),
			});
		},
	};

	return async (name, input) => {
		const handler = handlers[name];
		if (!handler) return result({ error: `unknown tool: ${name}` });
		try {
			return await handler(input ?? {});
		} catch (error) {
			console.log(`Tool ${name} failed: `, error.message);
			return result({ error: `${name} failed: ${error.message}` });
		}
	};
};
