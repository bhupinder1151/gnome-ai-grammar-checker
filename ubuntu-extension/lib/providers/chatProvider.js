import { BaseAIProvider } from './baseProvider.js';

/** A service with OpenAI's chat format, which most services understand. */
export class ChatProvider extends BaseAIProvider {
    async complete(prompt, text, apiKey, { model, cancellable } = {}) {
        const body = await this._send(this._payload(model || this.defaultModel, prompt, text), apiKey, cancellable);
        const choice = body.choices?.[0];
        if (choice?.finish_reason === 'length')
            throw new Error('The text is too long for this model. Try a shorter part.');
        const reply = choice?.message?.content;
        if (!reply)
            throw new Error('The model sent an empty reply. Try again.');
        return { text: reply, model: body.model ?? model };
    }

    // Lists the models, which checks the key without paying for a request.
    async testKey(apiKey, { cancellable } = {}) {
        await this._request('GET', '/models', { headers: this._headers(apiKey), cancellable });
    }

    async fetchModels(apiKey) {
        const body = await this._request('GET', '/models', { headers: this._headers(apiKey) });
        return this._textModels((body.data ?? []).map(model => model.id));
    }

    _payload(model, prompt, text) {
        return {
            model,
            messages: [
                { role: 'system', content: prompt },
                { role: 'user', content: text },
            ],
            response_format: { type: 'json_object' },
        };
    }

    _headers(apiKey) {
        return apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
    }

    _send(payload, apiKey, cancellable) {
        return this._request('POST', '/chat/completions', { headers: this._headers(apiKey), payload, cancellable });
    }
}

export class OpenAIProvider extends ChatProvider {
    constructor() {
        super({
            id: 'openai',
            name: 'OpenAI',
            baseUrl: 'https://api.openai.com/v1',
            keyUrl: 'https://platform.openai.com/api-keys',
            note: 'Not free: OpenAI charges your account for each correction.',
            models: [['gpt-6-luna', 'gpt-6-luna']],
        });
    }

    _payload(model, prompt, text) {
        const payload = super._payload(model, prompt, text);
        // Corrections do not need long thinking, which is slow and costs more.
        if (/^(gpt-[5-9]|o\d)/.test(model))
            payload.reasoning_effort = 'low';
        return payload;
    }
}

export class GroqProvider extends ChatProvider {
    constructor() {
        super({
            id: 'groq',
            name: 'Groq',
            baseUrl: 'https://api.groq.com/openai/v1',
            keyUrl: 'https://console.groq.com/keys',
            note: 'Has a free plan with a daily limit. Read its privacy policy before you use it for private text.',
            models: [['openai/gpt-oss-120b', 'openai/gpt-oss-120b'], ['openai/gpt-oss-20b', 'openai/gpt-oss-20b']],
        });
    }
}

export class MistralProvider extends ChatProvider {
    constructor() {
        super({
            id: 'mistral',
            name: 'Mistral',
            baseUrl: 'https://api.mistral.ai/v1',
            keyUrl: 'https://console.mistral.ai/api-keys',
            note: 'Read its prices and privacy policy before you use it for private text.',
            models: [['mistral-5-flash', 'mistral-5-flash'], ['mistral-5-nano', 'mistral-5-nano']],
        });
    }
}
