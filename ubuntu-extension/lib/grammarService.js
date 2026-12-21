import { SecretService } from './secretService.js';
import { HistoryService } from './historyService.js';
import { AIProviderFactory } from './providers/providerFactory.js';
import { buildPrompt, parseReply } from './prompt.js';

/** Corrects text with the chosen AI service and saves the result to the local history. */
export class GrammarService {
    constructor(settings) {
        this._settings = settings;
        this._secretService = new SecretService();
        this._providerFactory = new AIProviderFactory();
        this.historyService = new HistoryService(() => settings.get_int('history-max-items'));
    }

    get provider() {
        return this._providerFactory.getProvider(this._settings.get_string('active-provider'));
    }

    /** @returns {Promise<{entry: object, saved: boolean}>} the history entry, and whether it was saved */
    async fixGrammar(text, cancellable = null) {
        const provider = this.provider;
        let apiKey;
        try {
            apiKey = await this._secretService.getApiKey(provider.id);
        } catch (error) {
            throw new Error(`Could not read your API key from the keyring. (${error.message})`);
        }
        if (!apiKey)
            throw new Error(`Add your ${provider.name} API key in Settings first.`);

        const prompt = buildPrompt({
            style: this._settings.get_string('writing-style'),
            explain: this._settings.get_boolean('explain-mistakes'),
        });
        const reply = await provider.complete(prompt, text, apiKey, {
            model: this._settings.get_string(`${provider.id}-model`),
            cancellable,
        });
        const { correctedText, notes } = parseReply(reply.text);
        // Some models list mistakes that are not there.
        if (correctedText === text)
            notes.mistakes = [];
        cancellable?.set_error_if_cancelled();

        return this.historyService.addEntry({
            originalText: text,
            correctedText,
            notes,
            provider: provider.id,
            model: reply.model,
        });
    }
}
