let onSessionExpired = () => {};

/** AuthContext registers what to do when the server says to log in again. */
export const setSessionExpiredHandler = (handler) => {
	onSessionExpired = handler;
};

/** Call the API. Returns the JSON body, or throws an Error worth showing. */
export const api = async (path, { method = "GET", body, headers } = {}) => {
	let res;
	try {
		res = await fetch(`/api${path}`, {
			method,
			headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
			body: body && JSON.stringify(body),
		});
	} catch {
		throw new Error("Can't reach the server. Check your connection and try again.");
	}

	// A proxy in front of the server can answer with an HTML error page.
	const data = await res.json().catch(() => null);
	if (res.ok && data) return data;

	if (res.status === 401) onSessionExpired();
	throw new Error(data?.error ?? "The server had a problem. Try again in a minute.");
};
