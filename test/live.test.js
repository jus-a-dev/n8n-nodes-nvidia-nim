'use strict';
// Live tests against NVIDIA's API. Skipped unless NVIDIA_API_KEY is set.
//   NVIDIA_API_KEY=nvapi-... [NVIDIA_TEST_MODEL=vendor/model] npm run test:live

const test = require('node:test');
const assert = require('node:assert/strict');
const {
	NvidiaNimChatModel,
	fetchRequest,
	supplyDataContext,
	runCredentialTest,
} = require('./helpers');

const KEY = process.env.NVIDIA_API_KEY;
const MODEL = process.env.NVIDIA_TEST_MODEL || 'mistralai/mistral-large-4-1t-a52b';
const URL = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1';
const skip = KEY ? false : 'NVIDIA_API_KEY not set';
const node = new NvidiaNimChatModel();

async function chatModel(options = {}) {
	const ctx = supplyDataContext({
		credentials: { apiKey: KEY, url: URL },
		parameters: {
			model: { mode: 'id', value: MODEL },
			options: { temperature: 0, maxTokens: 256, ...options },
		},
	});
	return (await node.supplyData.call(ctx, 0)).response;
}

test('credential test accepts the real key', { skip, timeout: 60000 }, async () => {
	assert.equal(await runCredentialTest({ apiKey: KEY, url: URL }), 200);
});

test('credential test rejects a bad key', { skip, timeout: 60000 }, async () => {
	const status = await runCredentialTest({ apiKey: 'nvapi-not-a-real-key', url: URL });
	assert.ok([401, 403].includes(status), `expected 401 or 403, got ${status}`);
});

test('model picker lists live chat models', { skip, timeout: 60000 }, async () => {
	const ctx = {
		getCredentials: async () => ({ apiKey: KEY, url: URL }),
		helpers: {
			httpRequestWithAuthentication: async (_n, o) =>
				fetchRequest({ method: o.method, uri: o.url }),
		},
	};
	const { results } = await node.methods.listSearch.searchModels.call(ctx, '');
	assert.ok(results.length > 0);
});

test('chat completion returns text', { skip, timeout: 120000 }, async () => {
	const model = await chatModel();
	const reply = await model.invoke('Reply with the single word: pong');
	assert.match(String(reply.content).toLowerCase(), /pong/);
});

test('tool calling works (needed by the AI Agent node)', { skip, timeout: 120000 }, async () => {
	const model = await chatModel();
	const withTools = model.bindTools([
		{
			type: 'function',
			function: {
				name: 'multiply',
				description: 'Multiply two integers',
				parameters: {
					type: 'object',
					properties: { a: { type: 'integer' }, b: { type: 'integer' } },
					required: ['a', 'b'],
				},
			},
		},
	]);
	const reply = await withTools.invoke('Use the multiply tool to compute 1234 * 5678.');
	assert.ok(reply.tool_calls?.length > 0, 'expected a tool call');
	assert.equal(reply.tool_calls[0].name, 'multiply');
	assert.deepEqual(
		[Number(reply.tool_calls[0].args.a), Number(reply.tool_calls[0].args.b)].sort((x, y) => x - y),
		[1234, 5678],
	);
});

test('streaming yields chunks', { skip, timeout: 120000 }, async () => {
	const model = await chatModel();
	let text = '';
	let chunks = 0;
	for await (const chunk of await model.stream('Count from 1 to 5, separated by spaces.')) {
		text += chunk.content;
		chunks++;
	}
	assert.ok(chunks > 1, `expected several chunks, got ${chunks}`);
	assert.match(text, /1.*2.*3.*4.*5/s);
});
