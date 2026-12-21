import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

/**
 * HistoryService manages local chat history for the extension.
 * Persists data to ~/.local/share/grammar-assistant/history.json
 *
 * The shell and the preferences window each have their own instance, so the file
 * is read again every time. A cached copy would bring back cleared entries.
 */
export class HistoryService {
    /** @param {() => number} getMaxItems - read on every save, so setting changes apply at once */
    constructor(getMaxItems = () => 100) {
        this._getMaxItems = getMaxItems;
        this._lastChange = Promise.resolve();
        const dataDir = GLib.build_filenamev([GLib.get_user_data_dir(), 'grammar-assistant']);
        this._dirFile = Gio.File.new_for_path(dataDir);
        this._historyFile = Gio.File.new_for_path(GLib.build_filenamev([dataDir, 'history.json']));
    }

    _ensureDirectory() {
        if (!this._dirFile.query_exists(null)) {
            try {
                this._dirFile.make_directory_with_parents(null);
            } catch (e) {
                if (!e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS)) {
                    console.error('[GrammarAssistant] Failed to create data directory:', e);
                }
            }
        }
    }

    /**
     * Loads history entries asynchronously.
     * @returns {Promise<Array>}
     */
    async getEntries() {
        if (!this._historyFile.query_exists(null))
            return [];

        return new Promise(resolve => {
            this._historyFile.load_contents_async(null, (file, result) => {
                try {
                    const [, contents] = file.load_contents_finish(result);
                    const entries = JSON.parse(new TextDecoder().decode(contents));
                    resolve(Array.isArray(entries) ? entries : []);
                } catch (err) {
                    console.error('[GrammarAssistant] Error loading history:', err);
                    resolve([]);
                }
            });
        });
    }

    /** Runs changes one after another, so that none of them is lost. */
    _change(update) {
        const change = this._lastChange.then(async () => this._saveEntries(update(await this.getEntries())));
        this._lastChange = change.catch(() => {});
        return change;
    }

    /** Adds a correction to the top of the history. */
    async addEntry({ originalText, correctedText, notes, provider, model }) {
        const entry = {
            id: GLib.uuid_string_random(),
            timestamp: GLib.DateTime.new_now_local().to_unix(),
            originalText,
            correctedText,
            notes,
            provider,
            model,
        };
        await this._change(entries => [entry, ...entries].slice(0, this._getMaxItems()));
        return entry;
    }

    async deleteEntry(id) {
        await this._change(entries => entries.filter(entry => entry.id !== id));
    }

    async clear() {
        await this._change(() => []);
    }

    /**
     * Internal async save to disk.
     */
    async _saveEntries(entries) {
        this._ensureDirectory();
        const jsonStr = JSON.stringify(entries, null, 2);
        const bytes = new GLib.Bytes(jsonStr);

        return new Promise((resolve, reject) => {
            this._historyFile.replace_contents_bytes_async(
                bytes,
                null,
                false,
                Gio.FileCreateFlags.REPLACE_DESTINATION,
                null,
                (file, result) => {
                    try {
                        const [success] = file.replace_contents_finish(result);
                        resolve(success);
                    } catch (e) {
                        console.error('[GrammarAssistant] Error saving history:', e);
                        reject(e);
                    }
                }
            );
        });
    }
}
