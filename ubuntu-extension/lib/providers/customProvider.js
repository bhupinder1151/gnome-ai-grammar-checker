import GLib from 'gi://GLib';
import { ChatProvider } from './chatProvider.js';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1'];

/** Any other service with OpenAI's chat format, such as Ollama on this computer. */
export class CustomProvider extends ChatProvider {
    /** @param {Gio.Settings} settings */
    constructor(settings) {
        super({
            id: 'custom',
            name: 'Other service',
            baseUrl: '',
            keyUrl: '',
            note: 'Works with services that use the OpenAI format. Text stays on your computer only if the AI runs on it, for example with Ollama.',
            models: [['', '']],
        });
        this._settings = settings;
    }

    // An AI on this computer usually needs no key.
    isReady(_apiKey) {
        return this._settings.get_string('custom-url') !== '' && this._settings.get_string('custom-model') !== '';
    }

    // There is no list to check the key with that all of them have.
    async testKey(apiKey, { model, cancellable } = {}) {
        await this._send({ model, messages: [{ role: 'user', content: 'Respond with OK.' }] }, apiKey, cancellable);
    }

    _payload(model, prompt, text) {
        const payload = super._payload(model, prompt, text);
        // Not all of them know it, and the prompt asks for JSON anyway.
        delete payload.response_format;
        return payload;
    }

    // Async, so that a wrong address rejects like any other error.
    async _request(method, path, options) {
        this.baseUrl = this._safeAddress();
        return super._request(method, path, options);
    }

    /** The key and the text must not cross a network unencrypted. */
    _safeAddress() {
        const address = this._settings.get_string('custom-url').trim().replace(/\/+$/, '');
        let uri = null;
        try {
            uri = GLib.Uri.parse(address, GLib.UriFlags.NONE);
        } catch {
            // Reported below.
        }
        const scheme = uri?.get_scheme();
        const safe = uri?.get_host() && (scheme === 'https' || scheme === 'http' && LOCAL_HOSTS.includes(uri.get_host()));
        if (!safe)
            throw new Error('The address in Settings must start with https://, or with http://localhost for an AI on this computer.');
        return address;
    }
}
