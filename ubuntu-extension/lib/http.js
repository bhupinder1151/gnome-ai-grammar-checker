import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

const TIMEOUT_SECONDS = 60;

/**
 * Sends a request and reads the JSON reply.
 * @returns {Promise<{status: number, body: object|null}>} body is null if it is not JSON.
 */
export function requestJson(session, method, url, { headers = {}, payload = null, cancellable = null, timeoutSeconds = TIMEOUT_SECONDS } = {}) {
    return new Promise((resolve, reject) => {
        const message = Soup.Message.new(method, url);
        // A redirect would send the API key and the text to another address.
        message.add_flags(Soup.MessageFlags.NO_REDIRECT);
        for (const [name, value] of Object.entries(headers))
            message.request_headers.append(name, value);
        if (payload)
            message.set_request_body_from_bytes('application/json', new GLib.Bytes(JSON.stringify(payload)));

        // Limits the whole request. Soup's own timeout only covers silence, and
        // OpenRouter keeps sending blank lines while a slow model is working.
        const inner = new Gio.Cancellable();
        const cancelId = cancellable?.connect(() => inner.cancel());
        let timedOut = false;
        let timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, timeoutSeconds, () => {
            timeoutId = null;
            timedOut = true;
            inner.cancel();
            return GLib.SOURCE_REMOVE;
        });

        session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, inner, (source, result) => {
            if (timeoutId)
                GLib.source_remove(timeoutId);
            if (cancelId && !cancellable.is_cancelled())
                cancellable.disconnect(cancelId);
            try {
                const bytes = source.send_and_read_finish(result);
                let body = null;
                try {
                    body = JSON.parse(new TextDecoder().decode(bytes.toArray()));
                } catch {
                    // The caller reports it with the status.
                }
                // Not get_status(): it throws for codes Soup does not list, such as 429.
                resolve({ status: message.status_code, body });
            } catch (error) {
                if (timedOut)
                    reject(new Error('The AI took too long to answer. Try again.'));
                else if (error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                    reject(error);
                else
                    reject(new Error(`Could not connect. Check your internet connection. (${error.message})`));
            }
        });
    });
}
