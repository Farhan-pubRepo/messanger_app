import { test } from "node:test";
import assert from "node:assert/strict";
import { runAnthropicLoop, runOllamaLoop, MAX_TOOL_ROUNDS } from "../services/ai.service.js";

const history = [{ role: "user", content: "remind me to stretch in 10 minutes" }];

const fakeClient = (responses) => {
	const requests = [];
	return {
		requests,
		beta: {
			messages: {
				create: async (params) => {
					requests.push(structuredClone(params));
					return responses.shift();
				},
			},
		},
	};
};

test("anthropic loop runs a tool and returns the follow-up text", async () => {
	const client = fakeClient([
		{
			stop_reason: "tool_use",
			content: [
				{ type: "thinking", thinking: "", signature: "sig" },
				{ type: "tool_use", id: "tu_1", name: "set_reminder", input: { text: "stretch", delay_minutes: 10 } },
			],
		},
		{ stop_reason: "end_turn", content: [{ type: "text", text: "Done, I'll ping you at 12:10." }] },
	]);
	const executed = [];
	const executeTool = async (name, input) => {
		executed.push([name, input]);
		return '{"ok":true}';
	};

	const reply = await runAnthropicLoop({ history, executeTool, client, model: "test-model" });

	assert.equal(reply, "Done, I'll ping you at 12:10.");
	assert.deepEqual(executed, [["set_reminder", { text: "stretch", delay_minutes: 10 }]]);

	const second = client.requests[1].messages;
	assert.equal(second.length, 3);
	// The whole assistant turn, thinking block included, goes back unchanged.
	assert.equal(second[1].role, "assistant");
	assert.equal(second[1].content[0].type, "thinking");
	assert.deepEqual(second[2], {
		role: "user",
		content: [{ type: "tool_result", tool_use_id: "tu_1", content: '{"ok":true}' }],
	});
	assert.equal(client.requests[0].tools.length, 3);
});

test("anthropic loop sends parallel tool results in one user turn", async () => {
	const client = fakeClient([
		{
			stop_reason: "tool_use",
			content: [
				{ type: "tool_use", id: "a", name: "get_current_time", input: {} },
				{ type: "tool_use", id: "b", name: "search_past_messages", input: { query: "gym" } },
			],
		},
		{ stop_reason: "end_turn", content: [{ type: "text", text: "ok" }] },
	]);
	await runAnthropicLoop({ history, executeTool: async (n) => n, client });
	const turn = client.requests[1].messages[2];
	assert.deepEqual(turn.content.map((b) => b.tool_use_id), ["a", "b"]);
});

test("anthropic loop handles refusals", async () => {
	const client = fakeClient([{ stop_reason: "refusal", content: [] }]);
	const reply = await runAnthropicLoop({ history, executeTool: async () => "", client });
	assert.match(reply, /rather not/);
});

test("anthropic loop stops calling tools on the last round", async () => {
	const toolTurn = () => ({
		stop_reason: "tool_use",
		content: [{ type: "tool_use", id: "x", name: "get_current_time", input: {} }],
	});
	const responses = Array.from({ length: MAX_TOOL_ROUNDS - 1 }, toolTurn);
	responses.push({ stop_reason: "end_turn", content: [{ type: "text", text: "finally" }] });
	const client = fakeClient(responses);

	const reply = await runAnthropicLoop({ history, executeTool: async () => "{}", client });

	assert.equal(reply, "finally");
	assert.equal(client.requests.length, MAX_TOOL_ROUNDS);
	assert.equal(client.requests.at(-2).tool_choice, undefined);
	assert.deepEqual(client.requests.at(-1).tool_choice, { type: "none" });
});

const fakeFetch = (replies) => {
	const bodies = [];
	const fetchImpl = async (url, init) => {
		bodies.push(JSON.parse(init.body));
		return { ok: true, json: async () => ({ message: replies.shift() }) };
	};
	return { fetchImpl, bodies };
};

test("ollama loop runs tool calls, including string arguments", async () => {
	const { fetchImpl, bodies } = fakeFetch([
		{
			role: "assistant",
			content: "",
			tool_calls: [
				{ function: { name: "set_reminder", arguments: '{"text":"stretch","delay_minutes":10}' } },
			],
		},
		{ role: "assistant", content: "  Set for 10 minutes from now.  " },
	]);
	const executed = [];
	const reply = await runOllamaLoop({
		history,
		fetchImpl,
		executeTool: async (name, args) => {
			executed.push([name, args]);
			return '{"ok":true}';
		},
	});

	assert.equal(reply, "Set for 10 minutes from now.");
	assert.deepEqual(executed, [["set_reminder", { text: "stretch", delay_minutes: 10 }]]);
	assert.equal(bodies[0].messages[0].role, "system");
	assert.equal(bodies[0].tools.length, 3);
	assert.deepEqual(bodies[1].messages.at(-1), {
		role: "tool",
		tool_name: "set_reminder",
		content: '{"ok":true}',
	});
});

test("ollama loop drops tools on the last round", async () => {
	const toolTurn = () => ({
		role: "assistant",
		content: "",
		tool_calls: [{ function: { name: "get_current_time", arguments: {} } }],
	});
	const replies = Array.from({ length: MAX_TOOL_ROUNDS - 1 }, toolTurn);
	replies.push({ role: "assistant", content: "done" });
	const { fetchImpl, bodies } = fakeFetch(replies);

	const reply = await runOllamaLoop({ history, fetchImpl, executeTool: async () => "{}" });

	assert.equal(reply, "done");
	assert.ok(bodies.at(-2).tools);
	assert.equal(bodies.at(-1).tools, undefined);
});

test("ollama loop surfaces HTTP errors", async () => {
	const fetchImpl = async () => ({ ok: false, status: 404 });
	await assert.rejects(
		runOllamaLoop({ history, fetchImpl, executeTool: async () => "" }),
		/Ollama returned 404/
	);
});
