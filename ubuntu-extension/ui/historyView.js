import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';

export class HistoryView {
    constructor(historyService) {
        this._historyService = historyService;

        this.actor = new St.BoxLayout({
            vertical: true,
            style_class: 'grammar-input-box',
            x_expand: true,
            y_expand: true,
        });

        this._buildUI();
    }

    _buildUI() {
        // --- Header Row ---
        const headerRow = new St.BoxLayout({
            style_class: 'grammar-action-row',
            x_expand: true,
        });

        this._countLabel = new St.Label({
            text: 'Loading history...',
            style_class: 'grammar-status-info',
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
        });
        headerRow.add_child(this._countLabel);

        this._clearAllBtn = new St.Button({
            label: 'Clear All',
            style_class: 'grammar-clear-btn',
            can_focus: true,
        });
        this._clearAllBtn.connect('clicked', () => this._onClearAll());
        headerRow.add_child(this._clearAllBtn);

        this.actor.add_child(headerRow);

        // --- Scroll View ---
        this._scrollView = new St.ScrollView({
            style_class: 'grammar-history-scroll',
            x_expand: true,
            y_expand: true,
        });
        this._scrollView.set_policy(St.PolicyType.NEVER, St.PolicyType.AUTOMATIC);

        this._listContainer = new St.BoxLayout({
            vertical: true,
            style_class: 'grammar-history-list',
            x_expand: true,
        });

        this._scrollView.set_child(this._listContainer);
        this.actor.add_child(this._scrollView);
    }

    async refresh() {
        this._listContainer.destroy_all_children();

        const entries = await this._historyService.getEntries();
        const count = entries.length;
        this._countLabel.set_text(count === 1 ? '1 saved correction' : `${count} saved corrections`);
        this._clearAllBtn.reactive = (count > 0);

        if (count === 0) {
            const emptyLabel = new St.Label({
                text: 'No saved history yet.\nCorrections will be automatically stored here.',
                style_class: 'grammar-status-info',
                style: 'text-align: center; padding: 24px 0;',
                x_expand: true,
            });
            emptyLabel.get_clutter_text().set_line_wrap(true);
            this._listContainer.add_child(emptyLabel);
            return;
        }

        for (const entry of entries) {
            this._listContainer.add_child(this._createEntryItem(entry));
        }
    }

    _createEntryItem(entry) {
        const itemBox = new St.BoxLayout({
            vertical: true,
            style_class: 'grammar-history-item',
            x_expand: true,
        });

        // Meta Header Row
        const itemHeader = new St.BoxLayout({
            x_expand: true,
        });

        const dt = GLib.DateTime.new_from_unix_local(entry.timestamp);
        const timeStr = dt ? dt.format('%b %d, %H:%M') : '';

        const timeLabel = new St.Label({
            text: timeStr,
            style_class: 'grammar-history-timestamp',
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
        });
        itemHeader.add_child(timeLabel);

        // Copy button
        const copyBtn = new St.Button({
            label: 'Copy',
            style_class: 'grammar-icon-btn',
            can_focus: true,
        });
        copyBtn.connect('clicked', () => {
            const clipboard = St.Clipboard.get_default();
            clipboard.set_text(St.ClipboardType.CLIPBOARD, entry.correctedText);
            copyBtn.set_label('Copied!');
            GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
                copyBtn.set_label('Copy');
                return GLib.SOURCE_REMOVE;
            });
        });
        itemHeader.add_child(copyBtn);

        // Delete button
        const deleteBtn = new St.Button({
            label: '✕',
            style_class: 'grammar-icon-btn',
            can_focus: true,
        });
        deleteBtn.connect('clicked', async () => {
            await this._historyService.deleteEntry(entry.id);
            this.refresh();
        });
        itemHeader.add_child(deleteBtn);

        itemBox.add_child(itemHeader);

        // Original Text
        const origLabel = new St.Label({
            text: `“${entry.originalText}”`,
            style_class: 'grammar-history-original',
            x_expand: true,
        });
        origLabel.get_clutter_text().set_line_wrap(true);
        itemBox.add_child(origLabel);

        // Corrected Text
        const corrLabel = new St.Label({
            text: `→ ${entry.correctedText}`,
            style_class: 'grammar-history-corrected',
            x_expand: true,
        });
        corrLabel.get_clutter_text().set_line_wrap(true);
        itemBox.add_child(corrLabel);

        return itemBox;
    }

    async _onClearAll() {
        await this._historyService.clear();
        this.refresh();
    }
}
