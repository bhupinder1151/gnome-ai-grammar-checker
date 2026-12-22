import { BaseAIProvider } from './baseProvider.js';

/** The first model is the default. */
export const GEMINI_MODELS = [
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-flash-latest',
    'gemini-pro-latest',
];

// New API keys cannot use these any more.
const RETIRED = /^gemini-[12]\./;

const usableModel = model => !model || RETIRED.test(model) ? GEMINI_MODELS[0] : model;

const REFUSALS = ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION'];

export class GeminiProvider extends BaseAIProvider {
    constructor() {
        super('gemini', 'Google Gemini', 'https://generativelanguage.googleapis.com/v1beta', 'https://aistudio.google.com/apikey',
            'With a free key, Google may use your text to improve its products. Do not use it for private text.');
    }

    async complete(prompt, text, apiKey, { model, cancellable } = {}) {
        model = usableModel(model);
        const body = await this._generate(model, apiKey, cancellable, {
            system_instruction: { parts: [{ text: prompt }] },
            contents: [{ role: 'user', parts: [{ text }] }],
            generationConfig: {
                temperature: 0.2,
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
        await this._generate(usableModel(model), apiKey, cancellable, {
            contents: [{ role: 'user', parts: [{ text: 'Respond with OK.' }] }],
            generationConfig: { maxOutputTokens: 120 },
        });
    }

    _generate(model, apiKey, cancellable, payload) {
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
