import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

const TIMEOUT_SECONDS = 600; // the service's answer is valid for 10 minutes

const page = text => `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>AI Grammar Checker</title>
<style>body { font: 18px sans-serif; max-width: 30em; margin: 20vh auto; padding: 0 1em; color-scheme: light dark }</style>
<h1>AI Grammar Checker</h1><p>${text}</p></html>`;

/** 256 random bits that are safe in a URL. */
function randomText() {
    const stream = Gio.File.new_for_path('/dev/urandom').read(null);
    const bytes = stream.read_bytes(32, null).toArray();
    stream.close(null);
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

/** What the service compares with `verifier` later (PKCE, method S256). */
function challengeFor(verifier) {
    const hex = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, verifier, -1);
    const bytes = Uint8Array.from(hex.match(/../g), pair => parseInt(pair, 16));
    return GLib.base64_encode(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Opens a sign-in page and waits for the browser to come back with a code
 * (OAuth with PKCE). The browser comes back to a small server that only this
 * computer can reach, and that runs only until the user has answered.
 *
 * @param {object} options
 * @param {string} options.pageUrl
 * @param {object} options.pageOptions - extra parameters for the page
 * @param {(url: string) => void} options.openUrl
 * @param {(answer: object) => Promise<string>} options.exchange - trades the code for a key
 * @param {Gio.Cancellable} options.cancellable - stops waiting
 * @returns {Promise<string>} the key
 */
export function signInWithBrowser({ pageUrl, pageOptions, openUrl, exchange, cancellable }) {
    return new Promise((resolve, reject) => {
        const verifier = randomText();
        const state = randomText(); // shows that an answer belongs to this request
        const server = new Soup.Server();
        let answered = false;
        let timeoutId = null;
        let cancelId = 0;

        const finish = (settle, value) => {
            if (timeoutId)
                GLib.source_remove(timeoutId);
            timeoutId = null;
            // Disconnecting inside the 'cancelled' signal would wait for itself.
            if (cancelId && !cancellable.is_cancelled())
                cancellable.disconnect(cancelId);
            cancelId = 0;
            server.disconnect();
            settle(value);
        };
        const reply = (message, status, text) => {
            message.set_status(status, null);
            message.set_response('text/html', Soup.MemoryUse.COPY, new TextEncoder().encode(page(text)));
        };

        server.add_handler(null, (_server, message, path, query) => {
            if (path !== '/callback') {
                message.set_status(404, null);
                return;
            }
            if (answered || !query?.code || query.state !== state) {
                reply(message, 400, 'This answer was not expected. Go back to the extension and sign in again.');
                return;
            }
            answered = true;
            message.pause();
            exchange({ code: query.code, code_verifier: verifier, code_challenge_method: 'S256' }).then(
                key => {
                    reply(message, 200, 'You are signed in. You can close this page and open the extension again.');
                    return () => finish(resolve, key);
                },
                error => {
                    reply(message, 200, 'Signing in did not work. Go back to the extension and try again.');
                    return () => finish(reject, error);
                }
            ).then(done => {
                if (cancellable.is_cancelled())
                    return;
                // Closing the server earlier would cut off the page.
                message.connect('finished', () => GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                    done();
                    return GLib.SOURCE_REMOVE;
                }));
                message.unpause();
            }).catch(error => finish(reject, error));
        });

        try {
            server.listen_local(0, 0);
            const port = server.get_uris()[0].get_port();
            const parameters = {
                callback_url: `http://localhost:${port}/callback`,
                code_challenge: challengeFor(verifier),
                code_challenge_method: 'S256',
                state,
                ...pageOptions,
            };
            cancelId = cancellable.connect(() => finish(reject, new Error('Cancelled')));
            timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, TIMEOUT_SECONDS, () => {
                timeoutId = null;
                finish(reject, new Error('Signing in took too long. Try again.'));
                return GLib.SOURCE_REMOVE;
            });
            openUrl(`${pageUrl}?${Object.entries(parameters)
                .map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&')}`);
        } catch (error) {
            finish(reject, error);
        }
    });
}
