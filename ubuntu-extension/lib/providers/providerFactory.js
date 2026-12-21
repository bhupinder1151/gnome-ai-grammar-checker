import { GeminiProvider } from './geminiProvider.js';

/**
 * AIProviderFactory manages provider registration and resolution.
 * Adding future providers (OpenAI, Claude, DeepSeek) simply requires registering
 * a new BaseAIProvider subclass here.
 */
export class AIProviderFactory {
    constructor() {
        this._providers = new Map();
        
        // Register Gemini as default active provider
        const gemini = new GeminiProvider();
        this.registerProvider(gemini);
    }

    registerProvider(provider) {
        this._providers.set(provider.id, provider);
    }

    getProvider(providerId) {
        const provider = this._providers.get(providerId);
        if (!provider) {
            // Default fallback to gemini
            return this._providers.get('gemini');
        }
        return provider;
    }

    getAvailableProviders() {
        return Array.from(this._providers.values()).map(p => ({
            id: p.id,
            name: p.name,
        }));
    }
}
