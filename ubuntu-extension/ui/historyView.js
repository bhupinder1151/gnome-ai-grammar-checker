import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import { ensureActorVisibleInScrollView } from 'resource:///org/gnome/shell/misc/animationUtils.js';

const DOUBLE_CLICK_MS = 400;
const PAGE_SIZE = 50;

/** Saved corrections, newest first, grouped by day. */
export class HistoryView {
    /**
     * @param {HistoryService} historyService
     * @param {(entry: object, entries: object[]) => void} onOpen
     * @param {() => void} onFocusLost - called when the last focusable entry is gone
     */
    constructor(historyService, onOpen, onFocusLost) {
        this._historyService = historyService;
        this._onOpen = onOpen;
        this._onFocusLost = onFocusLost;
        this._rows = [];
        this._entries = [];
        this._shown = 0; // how many of them are in the list
        this._copiedBtn = null;
        this._copyTimeoutId = null;
        this._deletedAt = 0;
        this._confirmTimeoutId = null; // set while 'Clear all' waits for a second click
        this._destroyed = false;

        this.actor = new St.BoxLayout({
            vertical: true,
            style_class: 'gnex-view',
            x_expand: true,
        });

        this._scrollView = new St.ScrollView({
            style_class: 'gnex-history-scroll',
            x_expand: true,
        });
        this._scrollView.set_policy(St.PolicyType.NEVER, St.PolicyType.AUTOMATIC);
        this._scrollView.set_overlay_scrollbars(false);
        this._list = new St.BoxLayout({ vertical: true, x_expand: true });
        this._moreBtn = new St.Button({
            label: 'Show older',
            style_class: 'button flat gnex-btn',
            can_focus: true,
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._moreBtn.connect('clicked', () => {
            const first = this._shown;
            this._showMore();
            // The button may be hidden now, and the new entries come next anyway.
            this._rows[first].get_first_child().grab_key_focus();
        });
        this._moreBtn.connect('key-focus-in', () => ensureActorVisibleInScrollView(this._scrollView, this._moreBtn));
        const page = new St.BoxLayout({ vertical: true, x_expand: true });
        page.add_child(this._list);
        page.add_child(this._moreBtn);
        this._scrollView.set_child(page);
        this.actor.add_child(this._scrollView);

        const footer = new St.BoxLayout({ style_class: 'gnex-actions', x_expand: true });
        this._countLabel = new St.Label({
            style_class: 'gnex-status',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._clearAllBtn = new St.Button({
            label: 'Clear all',
            style_class: 'button flat gnex-btn',
            can_focus: true,
        });
        this._clearAllBtn.connect('clicked', () => this._onClearAll());
        footer.add_child(this._countLabel);
        footer.add_child(this._clearAllBtn);
        this.actor.add_child(footer);
    }

    /** @param {boolean} keepPages - keep the entries added with 'Show older' */
    async refresh(keepPages = false) {
        const entries = await this._historyService.getEntries();
        if (this._destroyed)
            return;

        const focus = global.stage.key_focus;
        const hadFocus = focus !== null && this.actor.contains(focus);
        const focusedRow = hadFocus ? this._rows.findIndex(row => row.contains(focus)) : -1;
        const focusedColumn = this._rows[focusedRow]?.get_children().indexOf(focus);

        this._resetCopyLabel();
        this._resetClearAll();
        this._rows = [];
        this._list.destroy_all_children();
        this._clearAllBtn.visible = entries.length > 0;
        this._countLabel.set_text(entries.length === 0
            ? 'Texts you correct are saved here, only on this computer.'
            : entries.length === 1 ? '1 correction' : `${entries.length} corrections`);
        this._scrollView.visible = entries.length > 0;

        this._entries = entries;
        this._lastDay = null;
        const count = keepPages ? Math.max(PAGE_SIZE, this._shown) : PAGE_SIZE;
        this._shown = 0;
        this._showMore(count);

        // The focused button is gone, so move on to the entry that took its place.
        if (hadFocus && entries.length === 0)
            this._onFocusLost();
        else if (focusedRow >= 0)
            this._rows[Math.min(focusedRow, this._rows.length - 1)].get_child_at_index(focusedColumn).grab_key_focus();
    }

    // Building many rows at once would freeze the desktop for a moment.
    _showMore(count = PAGE_SIZE) {
        for (const entry of this._entries.slice(this._shown, this._shown + count)) {
            const day = this._dayName(entry.timestamp);
            if (day !== this._lastDay) {
                this._list.add_child(new St.Label({ text: day, style_class: 'gnex-history-day' }));
                this._lastDay = day;
            }
            const row = this._createRow(entry);
            this._list.add_child(row);
            this._rows.push(row);
        }
        this._shown = Math.min(this._shown + count, this._entries.length);
        this._moreBtn.visible = this._shown < this._entries.length;
    }

    _dayName(timestamp) {
        const date = GLib.DateTime.new_from_unix_local(timestamp);
        const now = GLib.DateTime.new_now_local();
        const key = d => d.format('%Y-%m-%d');
        if (key(date) === key(now))
            return 'Today';
        if (key(date) === key(now.add_days(-1)))
            return 'Yesterday';
        return date.format(date.get_year() === now.get_year() ? '%A, %-d %B' : '%-d %B %Y');
    }

    _createRow(entry) {
        const row = new St.BoxLayout({ style_class: 'gnex-history-row', x_expand: true });

        const label = new St.Label({
            text: entry.correctedText.replace(/\s+/g, ' '),
            x_expand: true,
        });
        label.get_clutter_text().set_ellipsize(Pango.EllipsizeMode.END);
        const openBtn = new St.Button({
            child: label,
            style_class: 'button flat gnex-history-open',
            accessible_name: entry.correctedText,
            can_focus: true,
            x_expand: true,
        });
        openBtn.connect('clicked', () => this._onOpen(entry, this._entries));
        row.add_child(openBtn);

        const copyBtn = new St.Button({ label: 'Copy', style_class: 'button flat gnex-btn', can_focus: true });
        copyBtn.connect('clicked', () => this._onCopy(copyBtn, entry.correctedText));
        row.add_child(copyBtn);

        const deleteBtn = new St.Button({
            child: new St.Icon({ icon_name: 'edit-delete-symbolic', icon_size: 14 }),
            style_class: 'button flat gnex-icon-btn',
            accessible_name: `Delete: ${entry.correctedText}`,
            can_focus: true,
        });
        deleteBtn.connect('clicked', () => {
            // After a deletion, the next entry's button is under the pointer.
            const now = GLib.get_monotonic_time();
            if (now - this._deletedAt < DOUBLE_CLICK_MS * 1000)
                return;
            this._deletedAt = now;
            this._change(() => this._historyService.deleteEntry(entry.id));
        });
        row.add_child(deleteBtn);

        for (const button of row.get_children())
            button.connect('key-focus-in', () => ensureActorVisibleInScrollView(this._scrollView, button));

        return row;
    }

    _onClearAll() {
        if (this._confirmTimeoutId) {
            if (GLib.get_monotonic_time() - this._askedAt < DOUBLE_CLICK_MS * 1000)
                return;
            this._resetClearAll();
            this._change(() => this._historyService.clear());
            return;
        }
        this._askedAt = GLib.get_monotonic_time();
        this._clearAllBtn.set_label('Click again to delete all');
        this._clearAllBtn.add_style_class_name('gnex-btn-danger');
        this._confirmTimeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 4, () => {
            this._confirmTimeoutId = null;
            this._resetClearAll();
            return GLib.SOURCE_REMOVE;
        });
    }

    _resetClearAll() {
        if (this._confirmTimeoutId) {
            GLib.source_remove(this._confirmTimeoutId);
            this._confirmTimeoutId = null;
        }
        this._clearAllBtn.set_label('Clear all');
        this._clearAllBtn.remove_style_class_name('gnex-btn-danger');
    }

    async _change(action) {
        try {
            await action();
        } catch (error) {
            console.error('[AIGrammarChecker] Error updating history:', error);
        }
        await this.refresh(true);
    }

    _onCopy(button, text) {
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);
        this._resetCopyLabel();
        button.set_label('Copied');
        this._copiedBtn = button;
        this._copyTimeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
            this._copyTimeoutId = null;
            this._resetCopyLabel();
            return GLib.SOURCE_REMOVE;
        });
    }

    _resetCopyLabel() {
        if (this._copyTimeoutId) {
            GLib.source_remove(this._copyTimeoutId);
            this._copyTimeoutId = null;
        }
        this._copiedBtn?.set_label('Copy');
        this._copiedBtn = null;
    }

    destroy() {
        this._resetCopyLabel();
        this._resetClearAll();
        this._destroyed = true;
    }
}
