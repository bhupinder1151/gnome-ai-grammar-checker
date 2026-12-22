import { BaseAIProvider } from './baseProvider.js';

/** The 'openrouter-model' setting that lets the extension choose. */
export const AUTOMATIC = 'automatic';

// Tried in order: free models are often busy. The last one is OpenRouter's own
// pick among the free models that are working. OpenRouter allows three at most.
const AUTOMATIC_MODELS = [
    'nvidia/nemotron-3.5-super-vl:free',
    'nvidia/nemotron-3.5-lightning:free',
    'openrouter/free',
];

export class OpenRouterProvider extends BaseAIProvider {
    constructor() {
        super('openrouter', 'OpenRouter', 'https://openrouter.ai/api/v1', 'https://openrouter.ai/keys',
            'Most free models may store, train on or publish your text. Do not use them for private text.');
    }

    async complete(prompt, text, apiKey, { model, cancellable } = {}) {
        const automatic = !model || model === AUTOMATIC;
        const payload = {
            ...automatic ? { models: AUTOMATIC_MODELS } : { model },
            messages: [
                { role: 'system', content: prompt },
                { role: 'user', content: text },
            ],
            temperature: 0.2,
            max_tokens: 8192,
            response_format: { type: 'json_object' },
            // Thinking makes free models take up to a minute, and corrections do not need it.
            reasoning: { enabled: false },
        };
        const send = () => this._request('POST', '/chat/completions', {
            headers: { Authorization: `Bearer ${apiKey}` },
            payload,
            cancellable,
        });

        let body;
        try {
            body = await send();
        } catch (error) {
            // Some models cannot turn thinking off.
            if (!/reasoning is mandatory/i.test(error.message))
                throw error;
            delete payload.reasoning;
            body = await send();
        }

        const choice = body.choices?.[0];
        if (choice?.finish_reason === 'length')
            throw new Error('The text is too long for this model. Try a shorter part.');
        const reply = choice?.message?.content;
        if (!reply)
            throw new Error('The model sent an empty reply. Try again.');
        return { text: reply, model: body.model ?? model };
    }

    // Checks the key itself, so it does not use up a free request.
    async testKey(apiKey, { cancellable } = {}) {
        await this._request('GET', '/key', { headers: { Authorization: `Bearer ${apiKey}` }, cancellable });
    }

    /** Free text models available now. This list is public and needs no key. */
    async fetchFreeModels() {
        const body = await this._request('GET', '/models');
        return (body.data ?? [])
            .filter(model => model.id.endsWith(':free') && !model.id.startsWith('~') &&
                (model.architecture?.output_modalities ?? ['text']).includes('text'))
            .map(model => model.id)
            .sort();
    }

    _error(status, detail) {
        // 401 means a bad key. 403 means the text or the request was refused.
        return status === 403 ? new Error(`OpenRouter refused the request: ${detail}`) : super._error(status, detail);
    }
}
