// Minimal stand-ins for the n8n execution contexts the node uses. Tests run against dist/.
'use strict';

const {
	NvidiaNimChatModel,
} = require('../dist/nodes/NvidiaNimChatModel/NvidiaNimChatModel.node.js');
const { NvidiaNimApi } = require('../dist/credentials/NvidiaNimApi.credentials.js');

/** request-promise style helper (what ICredentialTestFunctions.helpers.request provides), built on fetch. */
async function fetchRequest(opts) {
	const res = await fetch(opts.uri, {
		method: opts.method,
		headers: { 'content-type': 'application/json', ...(opts.headers || {}) },
		body: opts.body ? JSON.stringify(opts.body) : undefined,
		signal: AbortSignal.timeout(opts.timeout || 30000),
	});
	const text = await res.text();
	let body;
	try {
		body = JSON.parse(text);
	} catch {
		body = text;
	}
	if (opts.resolveWithFullResponse) return { statusCode: res.status, body };
	if (!res.ok && opts.simple !== false) throw new Error(`HTTP ${res.status}`);
	return body;
}

function supplyDataContext({ credentials, parameters }) {
	const node = {
		id: 'n1',
		name: 'NVIDIA NIM Chat Model',
		type: 'nvidiaNimChatModel',
		typeVersion: 1,
		parameters,
	};
	return {
		getCredentials: async () => credentials,
		getNodeParameter: (name, _i, fallback, opts) => {
			const value = parameters[name] ?? fallback;
			if (opts?.extractValue && value && typeof value === 'object' && 'value' in value)
				return value.value;
			return value;
		},
		getNode: () => node,
		getWorkflow: () => ({ id: 'wf', name: 'test' }),
		getExecutionId: () => 'exec',
		getNextRunIndex: () => 0,
		getInputData: () => [{ json: {} }],
		addInputData: () => ({ index: 0 }),
		addOutputData: () => undefined,
		logger: { debug() {}, info() {}, warn() {}, error() {} },
		logAiEvent: () => undefined,
		helpers: { getSecureEgressFilter: () => 'disabled' },
	};
}

/** Evaluate the credential's test-request URL expression the way n8n does for "={{ ... }}". */
function credentialTestUrl(credentials) {
	const expr = new NvidiaNimApi().test.request.url;
	const body = expr.replace(/^=\{\{/, '').replace(/\}\}$/, '');
	return new Function('$credentials', `return (${body});`)(credentials);
}

/** Run the credential test like n8n: build the request, let the credential authenticate it, send it. */
async function runCredentialTest(credentials) {
	const cred = new NvidiaNimApi();
	const opts = await cred.authenticate(credentials, {
		method: cred.test.request.method,
		url: credentialTestUrl(credentials),
		headers: {},
	});
	const res = await fetch(opts.url, {
		method: opts.method,
		headers: opts.headers,
		signal: AbortSignal.timeout(30000),
	});
	return res.status;
}

module.exports = {
	NvidiaNimChatModel,
	NvidiaNimApi,
	fetchRequest,
	supplyDataContext,
	credentialTestUrl,
	runCredentialTest,
};
