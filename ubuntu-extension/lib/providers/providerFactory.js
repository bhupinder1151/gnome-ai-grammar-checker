import { GeminiProvider } from './geminiProvider.js';
import { OpenRouterProvider } from './openRouterProvider.js';

/** All AI services. The first one is the default. */
export class AIProviderFactory {
    constructor() {
        this.providers = [new GeminiProvider(), new OpenRouterProvider()];
    }

    getProvider(id) {
        return this.providers.find(provider => provider.id === id) ?? this.providers[0];
    }
}
