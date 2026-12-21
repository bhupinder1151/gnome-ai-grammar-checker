import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

/**
 * HistoryService manages local chat history for the extension.
 * Persists data to ~/.local/share/grammar-assistant/history.json
 */
export class HistoryService {
    constructor(maxItems = 100) {
        this._maxItems = maxItems;
        const dataDir = GLib.build_filenamev([GLib.get_user_data_dir(), 'grammar-assistant']);
        this._dirFile = Gio.File.new_for_path(dataDir);
        this._historyFile = Gio.File.new_for_path(GLib.build_filenamev([dataDir, 'history.json']));
        this._cachedEntries = null;
    }

    setMaxItems(maxItems) {
        this._maxItems = maxItems;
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
        if (this._cachedEntries !== null) {
            return this._cachedEntries;
        }

        if (!this._historyFile.query_exists(null)) {
            this._cachedEntries = [];
            return this._cachedEntries;
        }

        return new Promise((resolve) => {
            this._historyFile.load_contents_async(null, (file, result) => {
                try {
                    const [success, contents] = file.load_contents_finish(result);
                    if (success && contents) {
                        const jsonStr = new TextDecoder().decode(contents);
                        this._cachedEntries = JSON.parse(jsonStr);
                        if (!Array.isArray(this._cachedEntries)) {
                            this._cachedEntries = [];
                        }
                    } else {
                        this._cachedEntries = [];
                    }
                } catch (err) {
                    console.error('[GrammarAssistant] Error loading history:', err);
                    this._cachedEntries = [];
                }
                resolve(this._cachedEntries);
            });
        });
    }

    /**
     * Adds a new grammar fix entry to the beginning of the history.
     */
    async addEntry({ originalText, correctedText, changes, provider = 'gemini', model = '' }) {
        const entries = await this.getEntries();
        const newEntry = {
            id: GLib.uuid_string_random(),
            timestamp: GLib.DateTime.new_now_local().to_unix(),
            originalText: originalText.trim(),
            correctedText: correctedText.trim(),
            changes: changes || '',
            provider,
            model,
        };

        entries.unshift(newEntry);

        if (entries.length > this._maxItems) {
            entries.splice(this._maxItems);
        }

        this._cachedEntries = entries;
        await this._saveEntries(entries);
        return newEntry;
    }

    /**
     * Deletes a single history entry by its ID.
     */
    async deleteEntry(id) {
        const entries = await this.getEntries();
        const filtered = entries.filter(e => e.id !== id);
        this._cachedEntries = filtered;
        await this._saveEntries(filtered);
        return filtered;
    }

    /**
     * Clears all history entries.
     */
    async clear() {
        this._cachedEntries = [];
        await this._saveEntries([]);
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
