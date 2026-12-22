import Soup from 'gi://Soup?version=3.0';
import { requestJson } from '../http.js';

// Models in a service's list that cannot correct text.
const OTHER_PURPOSE = /embed|whisper|tts|audio|realtime|live|transcri|translate|image|banana|video|omni|sora|dall|moderation|guard|ocr|voxtral|orpheus|robotics|computer|search|decision/i;

/**
 * What an AI service has to provide. Prompt and reply format are shared by all
 * services (lib/prompt.js); a provider only knows how to send a prompt.
 */
export class BaseAIProvider {
    /** Whether signIn() gets a key without copying it. */
    canSignIn = false;

    /**
     * @param {object} service
     * @param {string} service.id - used for the 'active-provider' setting, the keyring and the `<id>-model` setting
     * @param {string} service.name - shown to the user
     * @param {string} service.baseUrl
     * @param {string} service.keyUrl - where the user gets a key
     * @param {string} service.note - cost, and what the service may do with the text
     * @param {string[][]} service.models - [ID, label] pairs that show before the full list is loaded; the first is the default
     */
    constructor({ id, name, baseUrl, keyUrl, note, models }) {
        if (new.target === BaseAIProvider)
            throw new TypeError('Cannot construct BaseAIProvider instances directly');
        this.id = id;
        this.name = name;
        this.baseUrl = baseUrl;
        this.keyUrl = keyUrl;
        this.note = note;
        this.models = models;
        this._session = new Soup.Session();
    }

    get defaultModel() {
        return this.models[0][0];
    }

    /** Whether corrections can be sent, given the saved key or null. */
    isReady(apiKey) {
        return apiKey !== null;
    }

    /**
     * Sends the user's text with the given instructions.
     * @returns {Promise<{text: string, model: string}>} the raw reply and the model that wrote it
     */
    async complete(_prompt, _text, _apiKey, { model: _model, cancellable: _cancellable } = {}) {
        throw new Error('complete() must be implemented by provider');
    }

    /** Resolves if the key works, rejects with a readable error if not. `badKey` is set if the key is the reason. */
    async testKey(_apiKey, { model: _model, cancellable: _cancellable } = {}) {
        throw new Error('testKey() must be implemented by provider');
    }

    /** @returns {Promise<string[]>} IDs of the models that can correct text */
    async fetchModels(_apiKey) {
        throw new Error('fetchModels() must be implemented by provider');
    }

    _textModels(ids) {
        return ids.filter(id => !OTHER_PURPOSE.test(id)).sort();
    }

    async _request(method, path, options) {
        const { status, body } = await requestJson(this._session, method, this.baseUrl + path, options);
        // OpenRouter can report an error inside a 200 reply.
        if (status === 200 && body && !body.error)
            return body;
        const detail = [body?.error?.message, body?.message, body?.detail].find(text => typeof text === 'string');
        const code = body?.error?.code;
        throw this._error(Number.isInteger(code) ? code : status, detail ?? `HTTP ${status}`);
    }

    _error(status, detail) {
        switch (status) {
        case 401:
        case 403:
            return Object.assign(new Error(`${this.name} did not accept your API key. Check it in Settings.`), { badKey: true });
        case 402:
            return new Error(`${this.name} says your account is out of credit.`);
        case 404:
            return new Error(`This model is not available. Choose another in Settings. (${detail})`);
        case 429:
            return new Error(`${this.name} is busy or your limit is used up. Wait a moment, or choose another model in Settings.`);
        default:
            if (status >= 500)
                return new Error(`${this.name} is having problems. Try again later. (${detail})`);
            return new Error(`${this.name} error: ${detail}`);
        }
    }
}
