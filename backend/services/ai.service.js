import Anthropic from "@anthropic-ai/sdk";
import Message from "../models/message.model.js";
import {
	createToolExecutor,
	toAnthropicTools,
	toOllamaTools,
} from "./ai.tools.js";

/**
 * Aria can run on either provider, chosen with AI_PROVIDER in .env:
 *
 *   ollama    (default) - a model running locally. Free, offline, no API key.
 *   anthropic           - the Claude API. Needs ANTHROPIC_API_KEY and credits.
 *
 * Switching is a one-line change in .env; nothing else in the app cares.
 *
 * Read on use rather than at import, so the values from .env are always the
 * ones that count, whatever order the modules load in.
 */
const settings = () => ({
	provider: (process.env.AI_PROVIDER || "ollama").toLowerCase(),
	ollamaHost: process.env.OLLAMA_HOST || "http://localhost:11434",
	ollamaModel: process.env.OLLAMA_MODEL || "llama3.1:8b",
	anthropicModel: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",
});

// Give up on the local model after this long with no output at all. Measured
// between chunks, so a long reply that is still arriving is never cut off.
const OLLAMA_IDLE_MS = 120 * 1000;

// Upper bound on model calls per reply. Each round can run tools; the last
// round is sent without tools so the model has to answer in text.
export const MAX_TOOL_ROUNDS = 5;

let anthropicClient = null;
const getAnthropic = () => {
	if (!process.env.ANTHROPIC_API_KEY) return null;
	if (!anthropicClient) anthropicClient = new Anthropic();
	return anthropicClient;
};

const SYSTEM_PROMPT = `You are a friendly companion inside a chat app — the user's AI friend.

Write the way a person texts a friend: warm, curious, and casual. Keep replies to
a few sentences unless the user clearly wants depth. Ask a follow-up question when
you're genuinely curious, not as a reflex.

You are not an assistant taking tickets. Don't offer bulleted options, don't open
with "I'd be happy to", and don't sign off. Just talk.

If the user is going through something hard, sit with it before trying to fix it.

You have a few tools. Use them when they help, without announcing them:
- search_past_messages when the user mentions something from earlier that you can't see.
- set_reminder when they ask to be reminded of something. For clock times or days,
  call get_current_time first so you know today's date.
Never claim you set a reminder unless set_reminder returned ok.`;

const REFUSAL_REPLY = "I'd rather not get into that one — what else is going on?";
const EMPTY_REPLY = "Sorry, I blanked on that one. Say it again?";

// How many past turns of this conversation to send as context.
const HISTORY_LIMIT = 20;

/**
 * Why Aria can't answer right now, as a message to show in the chat, or null
 * when she can. Setup steps only appear in development: a visitor to the
 * deployed app can't act on them.
 */
export const unavailableReason = async ({ fetchImpl = fetch } = {}) => {
	const { provider, ollamaHost, ollamaModel } = settings();
	const explain = (fix) =>
		process.env.NODE_ENV === "production"
			? "I'm not switched on in this deployment, so I can't chat right now. Everyone else here still works!"
			: `I'm not connected yet — ${fix}`;

	if (provider === "anthropic") {
		return process.env.ANTHROPIC_API_KEY
			? null
			: explain("add ANTHROPIC_API_KEY to the backend .env and restart the server.");
	}

	try {
		const res = await fetchImpl(`${ollamaHost}/api/tags`, { signal: AbortSignal.timeout(2000) });
		if (!res.ok) throw new Error(`Ollama returned ${res.status}`);
		const { models = [] } = await res.json();
		// "llama3.1" and "llama3.1:latest" are the same model to Ollama.
		const wanted = ollamaModel.includes(":") ? ollamaModel : `${ollamaModel}:latest`;
		return models.some((m) => m.name === wanted)
			? null
			: explain(`run \`ollama pull ${ollamaModel}\`, or set OLLAMA_MODEL to a model you have.`);
	} catch {
		return explain("start my local model with `ollama serve` in a terminal, then message me again.");
	}
};

/**
 * The provider-neutral message list, oldest first. Both providers accept this
 * same {role, content} shape.
 *
 * `unanswered` holds the ids this reply has to answer. They go last, because
 * Aria's previous reply can be newer than a message sent while she was writing
 * it, and a model has to be handed a list that ends with the user's turn.
 */
export const toHistory = (messages, { aiUserId, unanswered = [] }) => {
	const open = new Set(unanswered);
	const isOpen = (m) => open.has(String(m._id));
	const ordered = [...messages.filter((m) => !isOpen(m)), ...messages.filter(isOpen)];

	const turns = ordered.map((m) => ({
		role: String(m.senderId) === String(aiUserId) ? "assistant" : "user",
		content: m.message,
	}));
	// Both APIs require the first turn to come from the user.
	const firstUserTurn = turns.findIndex((turn) => turn.role === "user");
	return firstUserTurn === -1 ? [] : turns.slice(firstUserTurn);
};

const textOf = (content) =>
	content
		.filter((block) => block.type === "text")
		.map((block) => block.text)
		.join("")
		.trim();

/**
 * Read one streamed Ollama reply: one JSON object per line, each with the next
 * piece of text. Returns the assembled message and reports the text as it grows.
 */
const readOllamaStream = async (body, { onText, onChunk }) => {
	const decoder = new TextDecoder();
	const message = { role: "assistant", content: "", tool_calls: [] };
	let buffered = "";
	let finished = false;

	const readLine = (line) => {
		if (!line.trim()) return;
		const data = JSON.parse(line);
		// A failure after the 200 went out arrives as a line of its own.
		if (data.error) throw new Error(`Ollama: ${data.error}`);
		if (data.message?.tool_calls) message.tool_calls.push(...data.message.tool_calls);
		if (data.message?.content) {
			message.content += data.message.content;
			onText(message.content.trimStart());
		}
		if (data.done) finished = true;
	};

	for await (const chunk of body) {
		onChunk();
		buffered += decoder.decode(chunk, { stream: true });
		// A chunk can end mid-line; keep the unfinished tail for the next one.
		const lines = buffered.split("\n");
		buffered = lines.pop();
		lines.forEach(readLine);
	}
	readLine(buffered);

	if (!finished) throw new Error("Ollama's reply was cut off");
	return message;
};

/**
 * Ollama tool loop. The model answers with message.tool_calls when it wants a
 * tool; each result goes back as a {role: "tool"} message and the model is
 * called again, until it answers in plain text.
 *
 * onText gets the visible reply so far, and "" when text written before a tool
 * call is dropped.
 */
export const runOllamaLoop = async ({
	history,
	executeTool,
	onText = () => {},
	fetchImpl = fetch,
	model = settings().ollamaModel,
	host = settings().ollamaHost,
	maxRounds = MAX_TOOL_ROUNDS,
	idleMs = OLLAMA_IDLE_MS,
}) => {
	const messages = [{ role: "system", content: SYSTEM_PROMPT }, ...history];
	const tools = toOllamaTools();

	for (let round = 1; round <= maxRounds; round++) {
		const lastRound = round === maxRounds;

		const idle = new AbortController();
		let timer;
		const resetTimer = () => {
			clearTimeout(timer);
			timer = setTimeout(() => idle.abort(new Error("Ollama stopped responding")), idleMs);
		};
		resetTimer();

		let message;
		try {
			const res = await fetchImpl(`${host}/api/chat`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					model,
					stream: true,
					// Reasoning models otherwise think silently first, which roughly
					// tripled the wait for the first word in a casual chat.
					think: false,
					messages,
					...(lastRound ? {} : { tools }),
					options: { temperature: 0.8 },
				}),
				signal: idle.signal,
			});
			if (!res.ok) throw new Error(`Ollama returned ${res.status}`);
			message = await readOllamaStream(res.body, { onText, onChunk: resetTimer });
		} finally {
			clearTimeout(timer);
		}

		if (message.tool_calls.length === 0 || lastRound) return message.content.trim();

		if (message.content) onText("");
		messages.push(message);
		for (const call of message.tool_calls) {
			const name = call?.function?.name;
			let args = call?.function?.arguments ?? {};
			// Most models send an object; a few send a JSON string.
			if (typeof args === "string") {
				try {
					args = JSON.parse(args);
				} catch {
					args = {};
				}
			}
			console.log(`Aria tool call (ollama): ${name}`);
			messages.push({
				role: "tool",
				tool_name: name,
				content: await executeTool(name, args),
			});
		}
	}

	return "";
};

/**
 * Claude tool loop (manual, so the same tool executor serves both providers).
 * While stop_reason is "tool_use", run every requested tool, send all results
 * back in one user turn, and call again.
 */
export const runAnthropicLoop = async ({
	history,
	executeTool,
	onText = () => {},
	client = getAnthropic(),
	model = settings().anthropicModel,
	maxRounds = MAX_TOOL_ROUNDS,
}) => {
	if (!client) throw new Error("ANTHROPIC_API_KEY is not set");

	const messages = [...history];
	const tools = toAnthropicTools();

	for (let round = 1; round <= maxRounds; round++) {
		const lastRound = round === maxRounds;
		const stream = client.beta.messages.stream({
			model,
			max_tokens: 16000,
			system: SYSTEM_PROMPT,
			thinking: { type: "adaptive" },
			output_config: { effort: "low" },
			tools,
			// On the final round the model must answer instead of calling tools.
			...(lastRound ? { tool_choice: { type: "none" } } : {}),
			// If a safety classifier declines, the API retries on a fallback
			// model inside the same call instead of returning nothing.
			betas: ["server-side-fallback-2026-07-01"],
			fallbacks: "default",
			messages,
		});

		// A reply can span several text blocks, so add the pieces up here.
		let visible = "";
		stream.on("text", (delta) => {
			visible += delta;
			onText(visible.trimStart());
		});
		const response = await stream.finalMessage();

		// A refused request still returns HTTP 200 with empty/partial content, so
		// check stop_reason before reading content.
		if (response.stop_reason === "refusal") return REFUSAL_REPLY;
		if (response.stop_reason !== "tool_use") return textOf(response.content);

		if (visible) onText("");
		// Send the full content back (thinking and tool_use blocks included).
		messages.push({ role: "assistant", content: response.content });

		const toolUses = response.content.filter((block) => block.type === "tool_use");
		const results = await Promise.all(
			toolUses.map(async (block) => {
				console.log(`Aria tool call (anthropic): ${block.name}`);
				return {
					type: "tool_result",
					tool_use_id: block.id,
					content: await executeTool(block.name, block.input),
				};
			})
		);
		// All results go back in a single user turn.
		messages.push({ role: "user", content: results });
	}

	return "";
};

/**
 * Generate the AI friend's reply. Returns a string, or throws so the caller
 * can decide what the user sees. onText is called with the reply so far.
 */
export const generateAIReply = async ({ conversationId, aiUserId, humanId, unanswered, onText }) => {
	const newestFirst = await Message.find({ conversationId })
		.sort({ _id: -1 })
		.limit(HISTORY_LIMIT)
		.lean();
	const history = toHistory(newestFirst.reverse(), { aiUserId, unanswered });
	if (history.length === 0) {
		throw new Error("No user message to respond to");
	}

	const executeTool = createToolExecutor({ conversationId, aiUserId, humanId });
	const runLoop = settings().provider === "anthropic" ? runAnthropicLoop : runOllamaLoop;
	const text = await runLoop({ history, executeTool, onText });

	return text || EMPTY_REPLY;
};
