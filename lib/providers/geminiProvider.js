import { BaseAIProvider } from './baseProvider.js';

// Google has replaced these, or will soon.
const REPLACED = [
    [/^gemini-[12]\./, 'gemini-3.5-flash-lite'],
    [/^gemini-3\.[67]-flash$/, 'gemini-3.8-flash'],
];
// These can answer almost without thinking. The others allow 'low' at least.
const MINIMAL_THINKING = ['gemini-3.5-flash-lite', 'gemini-helium'];

const REFUSALS = ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION'];

export class GeminiProvider extends BaseAIProvider {
    constructor() {
        super({
            id: 'gemini',
            name: 'Google Gemini',
            baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
            keyUrl: 'https://aistudio.google.com/apikey',
            note: 'With a free key, Google may use your text to improve its products. Do not use it for private text.',
            models: [
                ['gemini-3.5-flash-lite', 'Gemini 3.5 Flash-Lite (free, fast)'],
                ['gemini-helium', 'Gemini Helium (free, newest)'],
                ['gemini-4-hydrogen', 'Gemini Hydrogen (free)'],
                ['gemini-3.8-flash', 'Gemini 3.8 Flash (free)'],
                ['gemini-4-neon', 'Gemini Neon (paid)'],
                ['gemini-4-carbon', 'Gemini Carbon (paid)'],
            ],
        });
    }

    async complete(prompt, text, apiKey, { model, cancellable } = {}) {
        model = this._usableModel(model);
        const body = await this._generate(model, apiKey, cancellable, {
            system_instruction: { parts: [{ text: prompt }] },
            contents: [{ role: 'user', parts: [{ text }] }],
            generationConfig: {
                maxOutputTokens: 8192,
                responseMimeType: 'application/json',
            },
        });

        const candidate = body.candidates?.[0];
        if (candidate?.finishReason === 'MAX_TOKENS')
            throw new Error('The text is too long to correct in one go. Try a shorter part.');
        const reply = (candidate?.content?.parts ?? [])
            .filter(part => part.text && !part.thought)
            .map(part => part.text)
            .join('');
        if (!reply && (body.promptFeedback?.blockReason || REFUSALS.includes(candidate?.finishReason)))
            throw new Error('Gemini refused to correct this text.');
        if (!reply)
            throw new Error('Gemini sent an empty reply. Try again.');
        return { text: reply, model };
    }

    async testKey(apiKey, { model, cancellable } = {}) {
        await this._generate(this._usableModel(model), apiKey, cancellable, {
            contents: [{ role: 'user', parts: [{ text: 'Respond with OK.' }] }],
            generationConfig: { maxOutputTokens: 120 },
        });
    }

    async fetchModels(apiKey) {
        const body = await this._request('GET', '/models?pageSize=1000', { headers: { 'x-goog-api-key': apiKey } });
        return this._textModels((body.models ?? [])
            .filter(model => model.supportedGenerationMethods?.includes('generateContent'))
            .map(model => model.name.replace(/^models\//, '')));
    }

    _usableModel(model) {
        return REPLACED.find(([old]) => old.test(model))?.[1] ?? (model || this.defaultModel);
    }

    _generate(model, apiKey, cancellable, payload) {
        // Corrections do not need long thinking, which newer models do unless told otherwise.
        if (model.startsWith('gemini-'))
            payload.generationConfig.thinkingConfig = { thinkingLevel: MINIMAL_THINKING.includes(model) ? 'minimal' : 'low' };
        return this._request('POST', `/models/${encodeURIComponent(model)}:generateContent`, {
            headers: { 'x-goog-api-key': apiKey },
            payload,
            cancellable,
        });
    }

    _error(status, detail) {
        // Gemini answers 400, not 401, when the key is wrong.
        return super._error(status === 400 && /api key/i.test(detail) ? 401 : status, detail);
    }
}
