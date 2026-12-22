import { ChatProvider } from './chatProvider.js';
import { signInWithBrowser } from '../browserSignIn.js';

/** The 'openrouter-model' setting that lets the extension choose. */
const AUTOMATIC = 'automatic';

// Tried in order: free models are often busy. The last one is OpenRouter's own
// pick among the free models that are working. OpenRouter allows three at most.
// Only free models: OpenRouter would charge for a paid one in this list.
const AUTOMATIC_MODELS = [
    'nvidia/nemotron-3.5-super-vl:free',
    'nvidia/nemotron-3.5-lightning:free',
    'openrouter/free',
];

export class OpenRouterProvider extends ChatProvider {
    canSignIn = true;

    constructor() {
        super({
            id: 'openrouter',
            name: 'OpenRouter',
            baseUrl: 'https://openrouter.ai/api/v1',
            keyUrl: 'https://openrouter.ai/keys',
            note: 'Most free models may store, train on or publish your text. Do not use them for private text.',
            models: [[AUTOMATIC, 'Automatic (free)']],
        });
    }

    /**
     * Lets the user approve a key for this extension in the browser.
     * @param {(url: string) => void} openUrl
     * @returns {Promise<string>} the new key, which belongs to the user's account
     */
    signIn(openUrl, cancellable) {
        return signInWithBrowser({
            pageUrl: 'https://openrouter.ai/auth',
            // Suggested on the page, where the user can change it. Free models cost nothing.
            pageOptions: { key_label: 'AI Grammar Checker', limit: '1' },
            openUrl,
            exchange: async answer => {
                const { key } = await this._request('POST', '/auth/keys', { payload: answer, cancellable });
                if (!key)
                    throw new Error('OpenRouter did not send a key. Try again.');
                return key;
            },
            cancellable,
        });
    }

    // Checks the key itself, so it does not use up a free request.
    async testKey(apiKey, { cancellable } = {}) {
        await this._request('GET', '/key', { headers: this._headers(apiKey), cancellable });
    }

    /** Free text models available now. This list is public and needs no key. */
    async fetchModels() {
        const body = await this._request('GET', '/models');
        return (body.data ?? [])
            .filter(model => model.id.endsWith(':free') && !model.id.startsWith('~') &&
                (model.architecture?.output_modalities ?? ['text']).includes('text'))
            .map(model => model.id)
            .sort();
    }

    _payload(model, prompt, text) {
        const payload = super._payload(model, prompt, text);
        if (model === AUTOMATIC) {
            delete payload.model;
            payload.models = AUTOMATIC_MODELS;
        }
        return {
            ...payload,
            temperature: 0.2,
            max_tokens: 8192,
            // Thinking makes free models take up to a minute, and corrections do not need it.
            reasoning: { enabled: false },
        };
    }

    async _send(payload, apiKey, cancellable) {
        try {
            return await super._send(payload, apiKey, cancellable);
        } catch (error) {
            // Some models cannot turn thinking off.
            if (!/reasoning is mandatory/i.test(error.message))
                throw error;
            const { reasoning: _reasoning, ...rest } = payload;
            return super._send(rest, apiKey, cancellable);
        }
    }

    _error(status, detail) {
        // 401 means a bad key. 403 means the text or the request was refused.
        return status === 403 ? new Error(`OpenRouter refused the request: ${detail}`) : super._error(status, detail);
    }
}
