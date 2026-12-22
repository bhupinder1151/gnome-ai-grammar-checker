// Run: gjs -m tests/http.test.js
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import System from 'system';
import { requestJson } from '../lib/http.js';

let failed = 0;
async function test(name, fn) {
    try {
        await fn();
        print(`ok   ${name}`);
    } catch (e) {
        failed++;
        print(`FAIL ${name}: ${e.message}`);
    }
}
function check(value, what) {
    if (!value)
        throw new Error(what);
}
async function failure(promise) {
    try {
        await promise;
    } catch (e) {
        return e;
    }
    throw new Error('should have failed');
}

const seen = [];
const server = new Soup.Server();
server.add_handler(null, (_server, message, path) => {
    seen.push(path);
    const reply = (status, type, text) => {
        message.set_status(status, null);
        message.set_response(type, Soup.MemoryUse.COPY, new TextEncoder().encode(text));
    };
    if (path === '/ok')
        reply(200, 'application/json', '\n\n{"text":"हाँ"}');
    else if (path === '/busy')
        reply(429, 'application/json', '{"error":{"message":"slow down"}}');
    else if (path === '/html')
        reply(502, 'text/html', '<h1>Bad gateway</h1>');
    else if (path === '/moved')
        message.set_redirect(302, '/elsewhere');
    else if (path === '/slow')
        message.pause(); // never answers
    else
        reply(200, 'application/json', '{}');
});
server.listen_local(0, Soup.ServerListenOptions.IPV4_ONLY);
const base = server.get_uris()[0].to_string().replace(/\/$/, '');
const session = new Soup.Session();
const get = (path, options) => requestJson(session, 'GET', base + path, options);

await test('reads JSON after blank lines', async () => {
    const { status, body } = await get('/ok');
    check(status === 200 && body.text === 'हाँ', JSON.stringify(body));
});
await test('reports status codes that Soup does not list', async () => {
    const { status, body } = await get('/busy');
    check(status === 429 && body.error.message === 'slow down', `${status}`);
});
await test('gives no body for a reply that is not JSON', async () => {
    const { status, body } = await get('/html');
    check(status === 502 && body === null, `${status} ${body}`);
});
await test('does not follow redirects with the API key', async () => {
    const { status } = await get('/moved', { headers: { 'x-goog-api-key': 'secret' } });
    check(status === 302, `${status}`);
    check(!seen.includes('/elsewhere'), 'followed');
});
await test('gives up after the time limit', async () => {
    const error = await failure(get('/slow', { timeoutSeconds: 1 }));
    check(error.message.includes('took too long'), error.message);
});
await test('can be cancelled', async () => {
    const cancellable = new Gio.Cancellable();
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
        cancellable.cancel();
        return GLib.SOURCE_REMOVE;
    });
    const error = await failure(get('/slow', { cancellable }));
    check(error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED), error.message);
});
await test('does nothing if it is already cancelled', async () => {
    const cancellable = new Gio.Cancellable();
    cancellable.cancel();
    const before = seen.length;
    const error = await failure(get('/ok', { cancellable }));
    check(error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED), error.message);
    check(seen.length === before, 'sent anyway');
});
await test('explains a failed connection', async () => {
    server.disconnect();
    const error = await failure(get('/ok'));
    check(error.message.startsWith('Could not connect. Check your internet connection.'), error.message);
});

System.exit(failed ? 1 : 0);
