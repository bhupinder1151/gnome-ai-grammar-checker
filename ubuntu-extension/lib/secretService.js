import Secret from 'gi://Secret';
import GLib from 'gi://GLib';

/**
 * SecretService manages encrypted storage of AI API keys using the GNOME Keyring
 * via the Secret Service API (libsecret).
 */
export class SecretService {
    constructor() {
        this._schema = new Secret.Schema(
            'org.gnome.shell.extensions.bhupinder1151.grammar_assistant',
            Secret.SchemaFlags.NONE,
            {
                'provider': Secret.SchemaAttributeType.STRING,
            }
        );
    }

    /**
     * Stores an API key encrypted in the user's default login keyring.
     * @param {string} provider - Provider identifier (e.g. 'gemini', 'openai').
     * @param {string} apiKey - The raw API key string to safely store.
     * @returns {Promise<boolean>}
     */
    async saveApiKey(provider, apiKey) {
        return new Promise((resolve, reject) => {
            const attributes = { 'provider': provider };
            const label = `Grammar Assistant API Key (${provider})`;

            Secret.password_store(
                this._schema,
                attributes,
                Secret.COLLECTION_DEFAULT,
                label,
                apiKey,
                null,
                (source, result) => {
                    try {
                        const success = Secret.password_store_finish(result);
                        resolve(success);
                    } catch (error) {
                        reject(error);
                    }
                }
            );
        });
    }

    /**
     * Retrieves an API key from the keyring into transient RAM.
     * @param {string} provider - Provider identifier (e.g. 'gemini').
     * @returns {Promise<string|null>} The secret key or null if not found.
     */
    async getApiKey(provider) {
        return new Promise((resolve, reject) => {
            const attributes = { 'provider': provider };

            Secret.password_lookup(
                this._schema,
                attributes,
                null,
                (source, result) => {
                    try {
                        const secret = Secret.password_lookup_finish(result);
                        resolve(secret || null);
                    } catch (error) {
                        reject(error);
                    }
                }
            );
        });
    }

    /**
     * Clears an API key from the keyring.
     * @param {string} provider - Provider identifier.
     * @returns {Promise<boolean>}
     */
    async clearApiKey(provider) {
        return new Promise((resolve, reject) => {
            const attributes = { 'provider': provider };

            Secret.password_clear(
                this._schema,
                attributes,
                null,
                (source, result) => {
                    try {
                        const cleared = Secret.password_clear_finish(result);
                        resolve(cleared);
                    } catch (error) {
                        reject(error);
                    }
                }
            );
        });
    }
}
