import type {
	ICredentialDataDecryptedObject,
	ILoadOptionsFunctions,
	INodeListSearchResult,
	INodeType,
	INodeTypeDescription,
	ISupplyDataFunctions,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { supplyModel } from '@n8n/ai-node-sdk';

import { NVIDIA_NIM_DEFAULT_URL } from '../../credentials/NvidiaNimApi.credentials';
import { chatModelOptions, modelIdsFrom, normalizeBaseUrl, toMaxTokens } from './utils';

type ModelOptions = {
	maxTokens?: number;
	temperature?: number;
	topP?: number;
	frequencyPenalty?: number;
	presencePenalty?: number;
	timeout?: number;
	maxRetries?: number;
};

function connection(credentials: ICredentialDataDecryptedObject) {
	return {
		baseUrl: normalizeBaseUrl(credentials.url as string | undefined, NVIDIA_NIM_DEFAULT_URL),
		apiKey: ((credentials.apiKey as string | undefined) ?? '').trim(),
	};
}

export class NvidiaNimChatModel implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'NVIDIA NIM Chat Model',
		name: 'nvidiaNimChatModel',
		icon: {
			light: 'file:../../icons/nvidia-nim.svg',
			dark: 'file:../../icons/nvidia-nim.dark.svg',
		},
		group: ['transform'],
		version: [1],
		subtitle: '={{ $parameter["model"].value }}',
		description: 'Chat model for AI nodes, served by NVIDIA NIM (build.nvidia.com or self-hosted)',
		defaults: {
			name: 'NVIDIA NIM Chat Model',
		},
		codex: {
			categories: ['AI'],
			subcategories: {
				AI: ['Language Models', 'Root Nodes'],
				'Language Models': ['Chat Models (Recommended)'],
			},
			resources: {
				primaryDocumentation: [{ url: 'https://github.com/jus-a-dev/n8n-nodes-nvidia-nim#readme' }],
			},
		},

		inputs: [],

		outputs: [NodeConnectionTypes.AiLanguageModel],
		outputNames: ['Model'],
		credentials: [
			{
				name: 'nvidiaNimApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Model',
				name: 'model',
				type: 'resourceLocator',
				default: { mode: 'list', value: '' },
				required: true,
				description: 'The model that generates the completion',
				modes: [
					{
						displayName: 'From List',
						name: 'list',
						type: 'list',
						typeOptions: {
							searchListMethod: 'searchModels',
							searchable: true,
						},
					},
					{
						displayName: 'ID',
						name: 'id',
						type: 'string',
						placeholder: 'e.g. mistralai/mistral-large-4-1t-a52b',
					},
				],
			},
			{
				displayName: 'Options',
				name: 'options',
				placeholder: 'Add Option',
				description: 'Additional options to add',
				type: 'collection',
				default: {},
				options: [
					{
						displayName: 'Frequency Penalty',
						name: 'frequencyPenalty',
						default: 0,
						typeOptions: { maxValue: 2, minValue: -2, numberPrecision: 1 },
						description:
							"Positive values penalize new tokens based on their existing frequency in the text so far, decreasing the model's likelihood to repeat the same line verbatim",
						type: 'number',
					},
					{
						displayName: 'Max Retries',
						name: 'maxRetries',
						default: 2,
						description: 'Maximum number of retries for a failed request',
						type: 'number',
						typeOptions: { minValue: 0 },
					},
					{
						displayName: 'Maximum Number of Tokens',
						name: 'maxTokens',
						default: -1,
						description:
							'The maximum number of tokens to generate in the completion. Use -1 to let the model decide.',
						type: 'number',
						typeOptions: { minValue: -1 },
					},
					{
						displayName: 'Presence Penalty',
						name: 'presencePenalty',
						default: 0,
						typeOptions: { maxValue: 2, minValue: -2, numberPrecision: 1 },
						description:
							"Positive values penalize new tokens based on whether they appear in the text so far, increasing the model's likelihood to talk about new topics",
						type: 'number',
					},
					{
						displayName: 'Sampling Temperature',
						name: 'temperature',
						default: 0.7,
						typeOptions: { maxValue: 2, minValue: 0, numberPrecision: 1 },
						description:
							'Controls randomness: lowering results in less random completions. As the temperature approaches zero, the model becomes deterministic and repetitive.',
						type: 'number',
					},
					{
						displayName: 'Timeout',
						name: 'timeout',
						default: 60000,
						description: 'Maximum time a request may take, in milliseconds',
						type: 'number',
						typeOptions: { minValue: 1000 },
					},
					{
						displayName: 'Top P',
						name: 'topP',
						default: 1,
						typeOptions: { maxValue: 1, minValue: 0, numberPrecision: 2 },
						description:
							'Controls diversity via nucleus sampling: 0.5 means half of all likelihood-weighted options are considered',
						type: 'number',
					},
				],
			},
		],
	};

	methods = {
		listSearch: {
			async searchModels(
				this: ILoadOptionsFunctions,
				filter?: string,
			): Promise<INodeListSearchResult> {
				const credentials = await this.getCredentials('nvidiaNimApi');
				const { baseUrl } = connection(credentials);
				const response = await this.helpers.httpRequestWithAuthentication.call(
					this,
					'nvidiaNimApi',
					{
						method: 'GET',
						url: `${baseUrl}/models`,
						json: true,
					},
				);
				if (!response || !Array.isArray((response as { data?: unknown }).data)) {
					throw new NodeOperationError(
						this.getNode(),
						'The endpoint did not return a model list. Check the Base URL in the credential: it should be the OpenAI-compatible root, usually ending in /v1.',
					);
				}
				return {
					results: chatModelOptions(modelIdsFrom(response), filter).map((id) => ({
						name: id,
						value: id,
					})),
				};
			},
		},
	};

	async supplyData(this: ISupplyDataFunctions, itemIndex: number) {
		const credentials = await this.getCredentials('nvidiaNimApi');
		const { baseUrl, apiKey } = connection(credentials);
		const model = this.getNodeParameter('model', itemIndex, '', { extractValue: true }) as string;
		const options = this.getNodeParameter('options', itemIndex, {}) as ModelOptions;

		return supplyModel(this, {
			type: 'openai',
			baseUrl,
			// The OpenAI client refuses an empty key; self-hosted NIMs without auth ignore it.
			apiKey: apiKey || 'no-key',
			model,
			temperature: options.temperature,
			topP: options.topP,
			frequencyPenalty: options.frequencyPenalty,
			presencePenalty: options.presencePenalty,
			maxTokens: toMaxTokens(options.maxTokens),
			timeout: options.timeout,
			maxRetries: options.maxRetries,
		});
	}
}
