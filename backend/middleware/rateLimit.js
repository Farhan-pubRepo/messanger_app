import { HttpError } from "./errors.js";

/**
 * Fixed window rate limiter, held in memory. That is enough for one server
 * process; running several would need a shared store such as Redis.
 */
export const rateLimit = ({ windowMs, max, key = (req) => req.ip, now = Date.now }) => {
	const windows = new Map(); // key -> { count, resetAt }

	return (req, res, next) => {
		const time = now();
		// Drop finished windows once the map gets big, so it can't grow forever.
		if (windows.size > 1000) {
			for (const [id, window] of windows) {
				if (window.resetAt <= time) windows.delete(id);
			}
		}

		const id = key(req);
		let window = windows.get(id);
		if (!window || window.resetAt <= time) {
			window = { count: 0, resetAt: time + windowMs };
			windows.set(id, window);
		}

		window.count++;
		if (window.count > max) {
			const seconds = Math.ceil((window.resetAt - time) / 1000);
			res.set("Retry-After", String(seconds));
			return next(new HttpError(429, "Too many requests. Wait a moment and try again."));
		}
		next();
	};
};
