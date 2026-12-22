import { BaseAIProvider } from './baseProvider.js';

// Claude's own format: its OpenAI-style address is only meant for trying things out.
export class ClaudeProvider extends BaseAIProvider {
    constructor() {
        super({
            id: 'anthropic',
            name: 'Claude',
            baseUrl: 'https://api.anthropic.com/v1',
            keyUrl: 'https://platform.claude.com/settings/keys',
            note: 'Not free: Anthropic charges your account for each correction.',
            models: [['claude-haiku-5-5', 'claude-haiku-5-5'], ['claude-sonnet-5-6', 'claude-sonnet-5-6']],
        });
    }

    async complete(prompt, text, apiKey, { model, cancellable } = {}) {
        model ||= this.defaultModel;
        const payload = {
            model,
            max_tokens: 16000,
            system: prompt,
            messages: [{ role: 'user', content: text }],
        };
        // Corrections do not need long thinking. Older models do not know this option.
        if (/^claude-[a-z]+-5/.test(model))
            payload.output_config = { effort: 'low' };
        const body = await this._request('POST', '/messages', { headers: this._headers(apiKey), payload, cancellable });

        if (body.stop_reason === 'max_tokens')
            throw new Error('The text is too long to correct in one go. Try a shorter part.');
        if (body.stop_reason === 'refusal')
            throw new Error('Claude refused to correct this text.');
        const reply = (body.content ?? []).filter(part => part.type === 'text').map(part => part.text).join('');
        if (!reply)
            throw new Error('Claude sent an empty reply. Try again.');
        return { text: reply, model: body.model ?? model };
    }

    async testKey(apiKey, { cancellable } = {}) {
        await this._request('GET', '/models', { headers: this._headers(apiKey), cancellable });
    }

    async fetchModels(apiKey) {
        const body = await this._request('GET', '/models?limit=1000', { headers: this._headers(apiKey) });
        return this._textModels((body.data ?? []).map(model => model.id));
    }

    _headers(apiKey) {
        return { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' };
    }
}
