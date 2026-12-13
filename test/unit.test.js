'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const utils = require('../dist/nodes/NvidiaNimChatModel/utils.js');
const {
	NvidiaNimChatModel,
	NvidiaNimApi,
	supplyDataContext,
	credentialTestUrl,
} = require('./helpers');

const node = new NvidiaNimChatModel();
const credential = new NvidiaNimApi();

test('normalizeBaseUrl trims trailing slashes and falls back to the default', () => {
	assert.equal(utils.normalizeBaseUrl('http://nim:8000/v1///', 'x'), 'http://nim:8000/v1');
	assert.equal(
		utils.normalizeBaseUrl('  ', 'https://integrate.api.nvidia.com/v1/'),
		'https://integrate.api.nvidia.com/v1',
	);
	assert.equal(utils.normalizeBaseUrl(undefined, 'https://a/v1'), 'https://a/v1');
});

test('the model picker hides embedding, safety and other non-chat models', () => {
	const ids = [
		'nvidia/nemotron-3.5-embed-8b',
		'mistralai/mistral-large-4-1t-a52b',
		'nvidia/llama-3.1-nemotron-safety-guard-8b-v3',
		'nvidia/nvclip',
		'snowflake/arctic-embed-l',
		'fastino/gliner2-pii',
		'nvidia/nemotron-3-ultra-550b-a55b',
	];
	assert.deepEqual(utils.chatModelOptions(ids), [
		'mistralai/mistral-large-4-1t-a52b',
		'nvidia/nemotron-3-ultra-550b-a55b',
	]);
	assert.deepEqual(utils.chatModelOptions(ids, 'MISTRAL'), ['mistralai/mistral-large-4-1t-a52b']);
});

test('modelIdsFrom tolerates malformed responses', () => {
	assert.deepEqual(utils.modelIdsFrom(undefined), []);
	assert.deepEqual(utils.modelIdsFrom({ data: 'nope' }), []);
	assert.deepEqual(utils.modelIdsFrom({ data: [{ id: 'a' }, { id: 3 }, {}, null] }), ['a']);
});

test('toMaxTokens maps -1 and 0 to "no limit"', () => {
	assert.equal(utils.toMaxTokens(-1), undefined);
	assert.equal(utils.toMaxTokens(0), undefined);
	assert.equal(utils.toMaxTokens(256), 256);
});

test('node is a language-model sub-node with a searchable model picker', () => {
	const d = node.description;
	assert.deepEqual(d.inputs, []);
	assert.deepEqual(d.outputs, ['ai_languageModel']);
	assert.equal(d.credentials[0].name, 'nvidiaNimApi');
	const model = d.properties.find((p) => p.name === 'model');
	assert.equal(model.type, 'resourceLocator');
	assert.equal(model.modes[0].typeOptions.searchListMethod, 'searchModels');
});

test('credential test checks the key against NVCF for NVIDIA-hosted URLs', () => {
	for (const url of [
		'https://integrate.api.nvidia.com/v1',
		' https://integrate.api.nvidia.com/v1/ ',
	]) {
		assert.equal(credentialTestUrl({ url }), 'https://api.nvcf.nvidia.com/v2/nvcf/functions');
	}
});

test('credential test checks /models for self-hosted NIM URLs', () => {
	assert.equal(credentialTestUrl({ url: 'http://nim:8000/v1/' }), 'http://nim:8000/v1/models');
	assert.equal(
		credentialTestUrl({ url: 'https://evil.example/integrate.api.nvidia.com' }),
		'https://evil.example/integrate.api.nvidia.com/models',
	);
});

test('credential defaults to the NVIDIA endpoint and only sends a key when one is set', async () => {
	assert.equal(
		credential.properties.find((p) => p.name === 'url').default,
		'https://integrate.api.nvidia.com/v1',
	);
	const withKey = await credential.authenticate({ apiKey: ' nvapi-abc ' }, { headers: {} });
	assert.equal(withKey.headers.Authorization, 'Bearer nvapi-abc');
	const noKey = await credential.authenticate({ apiKey: '' }, {});
	assert.equal(noKey.headers?.Authorization, undefined);
});

test('searchModels lists chat models through the authenticated helper', async () => {
	const calls = [];
	const ctx = {
		getCredentials: async () => ({ apiKey: 'k', url: 'http://nim/v1/' }),
		helpers: {
			httpRequestWithAuthentication: async (name, opts) => {
				calls.push([name, opts.url]);
				return { data: [{ id: 'b/chat' }, { id: 'a/chat' }, { id: 'x/embed-1' }] };
			},
		},
	};
	const res = await node.methods.listSearch.searchModels.call(ctx, '');
	assert.deepEqual(calls, [['nvidiaNimApi', 'http://nim/v1/models']]);
	assert.deepEqual(
		res.results.map((r) => r.value),
		['a/chat', 'b/chat'],
	);
});

test('supplyData builds an OpenAI-compatible chat model pointed at NIM', async () => {
	const ctx = supplyDataContext({
		credentials: { apiKey: 'nvapi-test', url: 'https://integrate.api.nvidia.com/v1/' },
		parameters: {
			model: { mode: 'list', value: 'mistralai/mistral-large-4-1t-a52b' },
			options: { temperature: 0.2, maxTokens: -1, topP: 0.9, maxRetries: 1, timeout: 5000 },
		},
	});
	const { response } = await node.supplyData.call(ctx, 0);
	assert.equal(response.model, 'mistralai/mistral-large-4-1t-a52b');
	assert.equal(response.temperature, 0.2);
	assert.equal(response.topP, 0.9);
	assert.equal(response.maxTokens, undefined);
	assert.equal(response.clientConfig.baseURL, 'https://integrate.api.nvidia.com/v1');
	assert.equal(typeof response.bindTools, 'function');
});

test('supplyData works without an API key (self-hosted NIM)', async () => {
	const ctx = supplyDataContext({
		credentials: { apiKey: '', url: 'http://nim:8000/v1' },
		parameters: {
			model: { mode: 'id', value: 'meta/llama-3.3-70b-instruct' },
			options: { maxTokens: 64 },
		},
	});
	const { response } = await node.supplyData.call(ctx, 0);
	assert.equal(response.clientConfig.baseURL, 'http://nim:8000/v1');
	assert.equal(response.maxTokens, 64);
});

test('normalizeBaseUrl drops a pasted /chat/completions endpoint', () => {
	assert.equal(
		utils.normalizeBaseUrl('http://nim:8000/v1/chat/completions', 'x'),
		'http://nim:8000/v1',
	);
	assert.equal(
		utils.normalizeBaseUrl('https://integrate.api.nvidia.com/v1/chat/completions/', 'x'),
		'https://integrate.api.nvidia.com/v1',
	);
});

test('credential test uses the key check only for the exact NVIDIA-hosted host', () => {
	const nvcf = 'https://api.nvcf.nvidia.com/v2/nvcf/functions';
	for (const url of [
		'https://integrate.api.nvidia.com/v1',
		'https://integrate.api.nvidia.com',
		'  https://integrate.api.nvidia.com/v1/  ',
		'HTTPS://INTEGRATE.API.NVIDIA.COM/v1',
	]) {
		assert.equal(credentialTestUrl({ url }), nvcf, url);
	}
	// Look-alike hosts and self-hosted endpoints must be checked at their own /models.
	assert.equal(
		credentialTestUrl({ url: 'https://integrate.api.nvidia.com.evil.example/v1' }),
		'https://integrate.api.nvidia.com.evil.example/v1/models',
	);
	assert.equal(credentialTestUrl({ url: 'http://nim:8000/v1/' }), 'http://nim:8000/v1/models');
});

test('searchModels fails with a clear message when the endpoint is not a model list', async () => {
	const ctx = {
		getCredentials: async () => ({ apiKey: '', url: 'http://nim/' }),
		getNode: () => ({ id: 'n1', name: 'NVIDIA NIM Chat Model', type: 'x', typeVersion: 1 }),
		helpers: { httpRequestWithAuthentication: async () => '<html>login</html>' },
	};
	await assert.rejects(
		() => node.methods.listSearch.searchModels.call(ctx, ''),
		/did not return a model list.*Base URL/s,
	);
});

test('supplyData passes every option through to the client', async () => {
	const ctx = supplyDataContext({
		credentials: { apiKey: 'nvapi-test', url: 'http://nim/v1' },
		parameters: {
			model: { mode: 'id', value: 'm' },
			options: {
				maxRetries: 0,
				timeout: 5000,
				frequencyPenalty: 0.5,
				presencePenalty: 0.25,
			},
		},
	});
	const { response } = await node.supplyData.call(ctx, 0);
	assert.equal(response.caller.maxRetries, 0); // 0 must not fall back to a default
	assert.equal(response.timeout, 5000);
	assert.equal(response.frequencyPenalty, 0.5);
	assert.equal(response.presencePenalty, 0.25);
	assert.equal(response.apiKey, 'nvapi-test');
});

test('supplyData sends a placeholder key when none is set', async () => {
	const ctx = supplyDataContext({
		credentials: { apiKey: '  ', url: 'http://nim/v1' },
		parameters: { model: { mode: 'id', value: 'm' }, options: {} },
	});
	const { response } = await node.supplyData.call(ctx, 0);
	assert.equal(response.apiKey, 'no-key');
});
