import { SecretService } from './secretService.js';
import { HistoryService } from './historyService.js';
import { AIProviderFactory } from './providers/providerFactory.js';

/**
 * GrammarService orchestrates the AI provider execution, encrypted secret retrieval,
 * and offline local history recording.
 */
export class GrammarService {
    constructor(settings = null) {
        this._settings = settings;
        this._secretService = new SecretService();
        this._historyService = new HistoryService();
        this._providerFactory = new AIProviderFactory();
    }

    get historyService() {
        return this._historyService;
    }

    get secretService() {
        return this._secretService;
    }

    /**
     * Executes the grammar fix workflow:
     * 1. Fetches active provider & model from settings.
     * 2. Retrieves decrypted API key from GNOME Keyring.
     * 3. Dispatches API call to provider.
     * 4. Appends to local history.
     */
    async fixGrammar(text, cancellable = null) {
        if (!text || !text.trim()) {
            throw new Error('Please enter some text to check.');
        }

        const providerId = this._settings ? this._settings.get_string('active-provider') : 'gemini';
        let model = this._settings ? this._settings.get_string('gemini-model') : 'gemini-3.5-flash-lite';
        if (!model || model.startsWith('gemini-1.') || model.startsWith('gemini-2.5')) {
            model = 'gemini-3.5-flash-lite';
            if (this._settings) {
                try {
                    this._settings.set_string('gemini-model', 'gemini-3.5-flash-lite');
                } catch (_) {}
            }
        }

        const provider = this._providerFactory.getProvider(providerId);
        if (!provider) {
            throw new Error(`AI Provider "${providerId}" is not available.`);
        }

        // Retrieve secret securely from GNOME Keyring into RAM
        const apiKey = await this._secretService.getApiKey(providerId);
        if (!apiKey) {
            throw new Error(`API key for ${provider.name} is missing. Please configure it in Extension Preferences.`);
        }

        const result = await provider.fixGrammar(text, apiKey, {
            model,
            cancellable,
        });

        // Persist to local offline history
        const savedEntry = await this._historyService.addEntry({
            originalText: text,
            correctedText: result.correctedText,
            changes: result.changes,
            provider: providerId,
            model,
        });

        return {
            ...result,
            id: savedEntry.id,
            timestamp: savedEntry.timestamp,
        };
    }
}
