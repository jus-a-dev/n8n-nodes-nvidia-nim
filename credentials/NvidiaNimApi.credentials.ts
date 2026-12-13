import type {
	ICredentialDataDecryptedObject,
	ICredentialTestRequest,
	ICredentialType,
	IHttpRequestOptions,
	INodeProperties,
	Icon,
} from 'n8n-workflow';

export const NVIDIA_NIM_DEFAULT_URL = 'https://integrate.api.nvidia.com/v1';

export class NvidiaNimApi implements ICredentialType {
	name = 'nvidiaNimApi';

	displayName = 'NVIDIA NIM API';

	icon: Icon = {
		light: 'file:../icons/nvidia-nim.svg',
		dark: 'file:../icons/nvidia-nim.dark.svg',
	};

	documentationUrl =
		'https://github.com/jus-a-dev/n8n-nodes-nvidia-nim?tab=readme-ov-file#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			description:
				'Your NVIDIA API key (starts with "nvapi-"), from build.nvidia.com. Leave empty for a self-hosted NIM that has no authentication.',
		},
		{
			displayName: 'Base URL',
			name: 'url',
			type: 'string',
			default: NVIDIA_NIM_DEFAULT_URL,
			required: true,
			description:
				'OpenAI-compatible endpoint. Use the default for NVIDIA-hosted models, or e.g. http://my-nim:8000/v1 for a self-hosted NIM.',
		},
	];

	/**
	 * NVIDIA's /v1/models endpoint answers without authentication, so it cannot tell a bad key from
	 * a good one. For NVIDIA-hosted keys, check the key against NVCF's function list instead (200
	 * for a valid key, 403 otherwise; no tokens used). For a self-hosted NIM, check /models.
	 */
	test: ICredentialTestRequest = {
		request: {
			method: 'GET',
			url: '={{ /^https:\\/\\/integrate\\.api\\.nvidia\\.com(\\/|$)/i.test(($credentials.url || "").trim()) ? "https://api.nvcf.nvidia.com/v2/nvcf/functions" : ($credentials.url || "").trim().replace(/\\/+$/, "") + "/models" }}',
		},
	};

	async authenticate(
		credentials: ICredentialDataDecryptedObject,
		requestOptions: IHttpRequestOptions,
	): Promise<IHttpRequestOptions> {
		const apiKey = (credentials.apiKey as string | undefined)?.trim();
		if (apiKey) {
			requestOptions.headers ??= {};
			requestOptions.headers['Authorization'] = `Bearer ${apiKey}`;
		}
		return requestOptions;
	}
}
