/**
 * BaseAIProvider defines the contract that all AI provider plugins must implement.
 * This allows adding OpenAI, Claude, DeepSeek, or local LLMs without modifying
 * the UI or history layers.
 */
export class BaseAIProvider {
    constructor(id, name) {
        if (new.target === BaseAIProvider) {
            throw new TypeError('Cannot construct BaseAIProvider instances directly');
        }
        this._id = id;
        this._name = name;
    }

    get id() {
        return this._id;
    }

    get name() {
        return this._name;
    }

    /**
     * Fixes grammar and clarity of the input text.
     * @param {string} text - Raw input text from the user.
     * @param {string} apiKey - Decrypted API key from SecretService.
     * @param {object} options - Configuration options (model, cancellable, etc.).
     * @returns {Promise<{ correctedText: string, changes: string, rawResponse: string }>}
     */
    async fixGrammar(text, apiKey, options = {}) {
        throw new Error('fixGrammar() must be implemented by provider');
    }

    /**
     * Validates if the given API key is valid.
     * @param {string} apiKey - API key to test.
     * @param {object} options - Optional parameters.
     * @returns {Promise<{ success: boolean, message: string }>}
     */
    async testConnection(apiKey, options = {}) {
        throw new Error('testConnection() must be implemented by provider');
    }
}
