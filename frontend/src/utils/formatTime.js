const DAY_MS = 24 * 60 * 60 * 1000;

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

export const isSameDay = (a, b) =>
	startOfDay(new Date(a)).getTime() === startOfDay(new Date(b)).getTime();

// Rounded, because a day is 23 or 25 hours long when the clocks change.
const daysAgo = (date, now) => Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);

/** "3:07 PM", in the reader's own locale. */
export const formatTime = (value) =>
	new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** "Today", "Yesterday", "Monday", then a date. */
export const formatDay = (value, now = new Date()) => {
	const date = new Date(value);
	const days = daysAgo(date, now);
	if (days <= 0) return "Today";
	if (days === 1) return "Yesterday";
	if (days < 7) return date.toLocaleDateString([], { weekday: "long" });
	return date.toLocaleDateString([], {
		month: "short",
		day: "numeric",
		...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
	});
};

/** The short version for the contact list: a time today, otherwise the day. */
export const formatWhen = (value, now = new Date()) =>
	isSameDay(value, now) ? formatTime(value) : formatDay(value, now);
