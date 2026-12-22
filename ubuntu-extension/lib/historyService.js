import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const DAMAGED_PREFIX = 'history.json.damaged-';

const isUsable = entry => typeof entry?.id === 'string' && typeof entry.originalText === 'string' &&
    typeof entry.correctedText === 'string' && Number.isSafeInteger(entry.timestamp) &&
    GLib.DateTime.new_from_unix_local(entry.timestamp) !== null; // null: out of range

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
                    console.error('[AIGrammarChecker] Failed to create data directory:', e);
                }
            }
        }
    }

    /** @returns {Promise<Array>} saved corrections, newest first; empty if they cannot be read */
    async getEntries() {
        try {
            return this._parse(await this._read()).filter(isUsable);
        } catch (error) {
            console.error('[AIGrammarChecker] Error loading history:', error);
            return [];
        }
    }

    /** @returns {Promise<string|null>} null if there is no history yet */
    _read() {
        return new Promise((resolve, reject) => {
            this._historyFile.load_contents_async(null, (file, result) => {
                try {
                    const [, contents] = file.load_contents_finish(result);
                    resolve(new TextDecoder().decode(contents));
                } catch (error) {
                    if (error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                        resolve(null);
                    else
                        reject(error);
                }
            });
        });
    }

    _parse(json) {
        if (json === null)
            return [];
        const entries = JSON.parse(json);
        if (!Array.isArray(entries))
            throw new Error('The history file does not hold a list');
        return entries;
    }

    /** Runs changes one after another, so that none of them is lost. */
    _change(update) {
        const change = this._lastChange.then(async () => {
            // If the file exists but cannot be read, this throws, so it is not overwritten.
            const json = await this._read();
            let entries;
            try {
                entries = this._parse(json);
            } catch (error) {
                console.error('[AIGrammarChecker] The history is damaged:', error);
                entries = null;
            }
            // Saving would lose whatever cannot be used, so keep the old file.
            if (!entries?.every(isUsable))
                this._historyFile.set_display_name(`${DAMAGED_PREFIX}${GLib.get_real_time()}`, null);
            await this._saveEntries(update((entries ?? []).filter(isUsable)));
        });
        this._lastChange = change.catch(() => {});
        return change;
    }

    /**
     * Adds a correction to the top of the history.
     * @returns {Promise<{entry: object, saved: boolean}>} the entry can be shown even if saving failed
     */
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
        try {
            await this._change(entries => [entry, ...entries].slice(0, this._getMaxItems()));
            return { entry, saved: true };
        } catch (error) {
            console.error('[AIGrammarChecker] Error saving to history:', error);
            return { entry, saved: false };
        }
    }

    async deleteEntry(id) {
        await this._change(entries => entries.filter(entry => entry.id !== id));
    }

    async clear() {
        await this._change(() => []);
        // Copies of damaged files hold old texts too.
        const files = this._dirFile.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
        for (const info of files) {
            if (info.get_name().startsWith(DAMAGED_PREFIX))
                files.get_child(info).delete(null);
        }
        files.close(null);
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
                // PRIVATE: only this user can read it.
                Gio.FileCreateFlags.REPLACE_DESTINATION | Gio.FileCreateFlags.PRIVATE,
                null,
                (file, result) => {
                    try {
                        const [success] = file.replace_contents_finish(result);
                        resolve(success);
                    } catch (e) {
                        reject(e);
                    }
                }
            );
        });
    }
}
