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
 */
const PROVIDER = (process.env.AI_PROVIDER || "ollama").toLowerCase();

const OLLAMA_HOST = process.env.OLLAMA_HOST || "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3.1:8b";
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";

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

/** True when the selected provider is actually usable right now. */
export const isAIConfigured = async () => {
	if (PROVIDER === "anthropic") return Boolean(process.env.ANTHROPIC_API_KEY);

	// Ollama: the server has to be running locally.
	try {
		const res = await fetch(`${OLLAMA_HOST}/api/tags`, {
			signal: AbortSignal.timeout(2000),
		});
		return res.ok;
	} catch {
		return false;
	}
};

/** Human-readable reason the provider isn't available, shown in the chat. */
export const notConfiguredMessage = () =>
	PROVIDER === "anthropic"
		? "I'm not connected yet — add ANTHROPIC_API_KEY to the backend .env and restart the server."
		: "I'm not connected yet — start my local model with `ollama serve` in a terminal, then message me again.";

/**
 * Build the provider-neutral message list from the stored conversation, oldest
 * first. Both providers accept this same {role, content} shape.
 */
const buildHistory = async (conversation, aiUserId) => {
	const messages = await Message.find({ _id: { $in: conversation.messages } })
		.sort({ createdAt: -1 })
		.limit(HISTORY_LIMIT)
		.lean();

	return messages
		.reverse()
		.map((m) => ({
			role: String(m.senderId) === String(aiUserId) ? "assistant" : "user",
			content: m.message,
		}))
		// Both APIs require the first turn to come from the user.
		.reduce((acc, turn) => {
			if (acc.length === 0 && turn.role !== "user") return acc;
			return [...acc, turn];
		}, []);
};

const textOf = (content) =>
	content
		.filter((block) => block.type === "text")
		.map((block) => block.text)
		.join("")
		.trim();

/**
 * Ollama tool loop. The model answers with message.tool_calls when it wants a
 * tool; each result goes back as a {role: "tool"} message and the model is
 * called again, until it answers in plain text.
 */
export const runOllamaLoop = async ({
	history,
	executeTool,
	fetchImpl = fetch,
	model = OLLAMA_MODEL,
	host = OLLAMA_HOST,
	maxRounds = MAX_TOOL_ROUNDS,
}) => {
	const messages = [{ role: "system", content: SYSTEM_PROMPT }, ...history];
	const tools = toOllamaTools();

	for (let round = 1; round <= maxRounds; round++) {
		const lastRound = round === maxRounds;
		const res = await fetchImpl(`${host}/api/chat`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				model,
				stream: false,
				messages,
				...(lastRound ? {} : { tools }),
				options: { temperature: 0.8 },
			}),
			// Local generation is fast, but a cold model load can take a while.
			signal: AbortSignal.timeout(120000),
		});

		if (!res.ok) {
			throw new Error(`Ollama returned ${res.status}`);
		}

		const data = await res.json();
		const message = data?.message ?? {};
		const toolCalls = message.tool_calls ?? [];

		if (toolCalls.length === 0 || lastRound) {
			return (message.content || "").trim();
		}

		messages.push(message);
		for (const call of toolCalls) {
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
			console.log(`Aria tool call (ollama): ${name}`, args);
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
	client = getAnthropic(),
	model = ANTHROPIC_MODEL,
	maxRounds = MAX_TOOL_ROUNDS,
}) => {
	if (!client) throw new Error("ANTHROPIC_API_KEY is not set");

	const messages = [...history];
	const tools = toAnthropicTools();

	for (let round = 1; round <= maxRounds; round++) {
		const lastRound = round === maxRounds;
		const response = await client.beta.messages.create({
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

		// A refused request still returns HTTP 200 with empty/partial content, so
		// check stop_reason before reading content.
		if (response.stop_reason === "refusal") return REFUSAL_REPLY;
		if (response.stop_reason !== "tool_use") return textOf(response.content);

		// Send the full content back (thinking and tool_use blocks included).
		messages.push({ role: "assistant", content: response.content });

		const toolUses = response.content.filter((block) => block.type === "tool_use");
		const results = await Promise.all(
			toolUses.map(async (block) => {
				console.log(`Aria tool call (anthropic): ${block.name}`, block.input);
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
 * can decide what the user sees.
 */
export const generateAIReply = async (conversation, aiUserId, humanId) => {
	const history = await buildHistory(conversation, aiUserId);
	if (history.length === 0) {
		throw new Error("No user message to respond to");
	}

	const executeTool = createToolExecutor({ conversation, aiUserId, humanId });
	const text =
		PROVIDER === "anthropic"
			? await runAnthropicLoop({ history, executeTool })
			: await runOllamaLoop({ history, executeTool });

	return text || EMPTY_REPLY;
};
