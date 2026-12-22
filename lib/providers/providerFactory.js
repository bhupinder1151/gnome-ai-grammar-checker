import { OpenRouterProvider } from './openRouterProvider.js';
import { GeminiProvider } from './geminiProvider.js';
import { OpenAIProvider, GroqProvider, MistralProvider } from './chatProvider.js';
import { ClaudeProvider } from './claudeProvider.js';
import { CustomProvider } from './customProvider.js';

/** All AI services, in the order of the menu in Settings. The first one is the default. */
export class AIProviderFactory {
    /** @param {Gio.Settings} settings */
    constructor(settings) {
        this.providers = [
            new OpenRouterProvider(),
            new GeminiProvider(),
            new OpenAIProvider(),
            new ClaudeProvider(),
            new GroqProvider(),
            new MistralProvider(),
            new CustomProvider(settings),
        ];
    }

    getProvider(id) {
        return this.providers.find(provider => provider.id === id) ?? this.providers[0];
    }
}
