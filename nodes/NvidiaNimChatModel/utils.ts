/**
 * Strip trailing slashes so `${baseUrl}/models` never contains `//`, and a pasted
 * `.../chat/completions` endpoint, so the base URL is the OpenAI-compatible root (e.g. `.../v1`).
 */
export function normalizeBaseUrl(url: string | undefined, fallback: string): string {
	const value = (url ?? '').trim() || fallback;
	return value.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '').replace(/\/+$/, '');
}

/**
 * The /models endpoint also lists embedding, reranking, safety and vision-detector models, which
 * cannot back a chat model. Hide them from the model picker; they can still be entered by ID.
 */
const NON_CHAT_MODEL =
	/(embed|rerank|retriever|nvclip|clip\b|guard|safety|detector|gliner|pii|calibration|parse|ocr|asr|tts|whisper)/i;

export function isChatModelId(id: string): boolean {
	return !NON_CHAT_MODEL.test(id);
}

type ModelList = { data?: Array<{ id?: unknown }> } | undefined;

export function modelIdsFrom(response: ModelList): string[] {
	if (!response || !Array.isArray(response.data)) return [];
	return response.data
		.map((model) => (typeof model?.id === 'string' ? model.id : ''))
		.filter((id) => id.length > 0);
}

/** Model IDs for the picker: chat models only, optionally filtered, sorted. */
export function chatModelOptions(ids: string[], filter?: string): string[] {
	const needle = (filter ?? '').trim().toLowerCase();
	return ids
		.filter(isChatModelId)
		.filter((id) => !needle || id.toLowerCase().includes(needle))
		.sort((a, b) => a.localeCompare(b));
}

/** A negative or zero token limit means "no limit" (let the model decide). */
export function toMaxTokens(value: number | undefined): number | undefined {
	return typeof value === 'number' && value > 0 ? value : undefined;
}
