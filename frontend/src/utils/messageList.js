import { isSameDay } from "./formatTime.js";

const GROUP_GAP_MS = 5 * 60 * 1000;

/**
 * Work out how each message is drawn: a date line above the first of each day,
 * and one time stamp per run of quick messages from the same person.
 */
export const layoutMessages = (messages) =>
	messages.map((message, i) => {
		const previous = messages[i - 1];
		const next = messages[i + 1];
		const joins = (a, b) =>
			Boolean(a && b) &&
			a.senderId === b.senderId &&
			isSameDay(a.createdAt, b.createdAt) &&
			Math.abs(Date.parse(b.createdAt) - Date.parse(a.createdAt)) < GROUP_GAP_MS;

		return {
			message,
			startsDay: !previous || !isSameDay(previous.createdAt, message.createdAt),
			startsGroup: !joins(previous, message),
			endsGroup: !joins(message, next),
		};
	});
