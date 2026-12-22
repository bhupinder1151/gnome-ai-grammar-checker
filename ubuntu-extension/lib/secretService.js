import Gio from 'gi://Gio';
import Secret from 'gi://Secret';

Gio._promisify(Secret, 'password_store', 'password_store_finish');
Gio._promisify(Secret, 'password_lookup', 'password_lookup_finish');
Gio._promisify(Secret, 'password_clear', 'password_clear_finish');

/** Keeps the API keys encrypted in the GNOME Keyring, one for each AI service. */
export class SecretService {
    constructor() {
        this._schema = new Secret.Schema(
            'org.gnome.shell.extensions.bhupinder1151.grammar_assistant',
            Secret.SchemaFlags.NONE,
            { provider: Secret.SchemaAttributeType.STRING }
        );
    }

    /** @param {string} provider - ID of the AI service, such as 'gemini' */
    async saveApiKey(provider, apiKey) {
        await Secret.password_store(this._schema, { provider }, Secret.COLLECTION_DEFAULT,
            `AI Grammar Checker API key (${provider})`, apiKey, null);
    }

    /** @returns {Promise<string|null>} null if no key is saved */
    async getApiKey(provider) {
        return await Secret.password_lookup(this._schema, { provider }, null) || null;
    }

    async clearApiKey(provider) {
        await Secret.password_clear(this._schema, { provider }, null);
    }
}
