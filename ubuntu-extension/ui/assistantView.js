import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import { ensureActorVisibleInScrollView } from 'resource:///org/gnome/shell/misc/animationUtils.js';

import { diffTexts, countChanges, toPangoMarkup, mistakeMarkup, escapeMarkup, REMOVED_COLOR } from '../lib/markup.js';

/**
 * One sheet of paper with two states: writing (the entry) and result (the
 * corrected text with proofreader's marks, in the same place).
 */
export class AssistantView {
    constructor(grammarService, onEntryAdded = null) {
        this._grammarService = grammarService;
        this._onEntryAdded = onEntryAdded;
        this._result = null; // { entry, correctedText, segments, count }
        this._wrapped = []; // labels in the notes whose height is set by _queueFit
        this._mistakeLabels = []; // [label, mistake], painted again when the theme changes
        this._removedColor = REMOVED_COLOR.light;
        this._drafts = []; // unsent texts that were on the sheet when history entries were opened
        this._showMarks = true;
        this._cancellable = null; // set while a request is running
        this._copiedBtn = null;
        this._resetCopyTimeoutId = null;
        this._fitIdleId = null;

        this.actor = new St.BoxLayout({
            vertical: true,
            style_class: 'gnex-view',
            x_expand: true,
        });

        this._buildSheet();
        this._buildStatus();
        this._buildActions();
        this._update();
        this._showHint();
    }

    _buildSheet() {
        this._sheet = new St.ScrollView({
            style_class: 'gnex-sheet',
            x_expand: true,
            reactive: true,
        });
        this._sheet.set_policy(St.PolicyType.NEVER, St.PolicyType.AUTOMATIC);
        this._sheet.set_overlay_scrollbars(false);

        // St.ScrollView needs a scrollable child, so the entry and result sit in a box.
        this._page = new St.BoxLayout({ vertical: true, x_expand: true });
        this._page.connect('notify::width', () => this._queueFit());

        this._entry = new St.Entry({
            hint_text: 'Type or paste your text',
            accessible_name: 'Text to correct',
            style_class: 'gnex-entry',
            can_focus: true,
            x_expand: true,
            y_align: Clutter.ActorAlign.START,
        });
        const text = this._entry.get_clutter_text();
        text.set_single_line_mode(false);
        text.set_line_wrap(true);
        text.set_line_wrap_mode(Pango.WrapMode.WORD_CHAR);
        text.set_activatable(false);
        text.set_y_align(Clutter.ActorAlign.START);

        text.connect('key-press-event', (actor, event) => {
            const symbol = event.get_key_symbol();
            const isControl = (event.get_state() & Clutter.ModifierType.CONTROL_MASK) !== 0;
            if (isControl && (symbol === Clutter.KEY_Return || symbol === Clutter.KEY_KP_Enter)) {
                this._submit();
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });
        text.connect('text-changed', () => {
            this._queueFit();
            if (!this._result && !this._cancellable) {
                this._showHint();
                this._update();
            }
        });
        text.connect('cursor-changed', () => this._scrollToCursor());
        text.connect('key-focus-in', () => this._sheet.add_style_class_name('gnex-sheet-focused'));
        text.connect('key-focus-out', () => this._sheet.remove_style_class_name('gnex-sheet-focused'));
        this._sheet.connect('button-press-event', () => {
            if (!this._result)
                this._entry.grab_key_focus();
            return Clutter.EVENT_PROPAGATE;
        });

        this._resultLabel = new St.Label({
            style_class: 'gnex-result',
            x_expand: true,
            visible: false,
        });
        const resultText = this._resultLabel.get_clutter_text();
        resultText.set_line_wrap(true);
        resultText.set_line_wrap_mode(Pango.WrapMode.WORD_CHAR);
        resultText.set_ellipsize(Pango.EllipsizeMode.NONE);

        this._page.add_child(this._entry);
        this._page.add_child(this._resultLabel);
        this._notes = new St.BoxLayout({ vertical: true, style_class: 'gnex-notes', x_expand: true, visible: false });
        this._page.add_child(this._notes);
        // Heights cannot be measured while the popup is closed.
        this._page.connect('notify::mapped', () => {
            if (this._page.mapped)
                this._queueFit();
        });
        this._sheet.set_child(this._page);
        // Pasted text makes the page taller only after the cursor has moved.
        this._sheet.get_vadjustment().connect('notify::upper', () => {
            if (!this._result)
                this._scrollToCursor();
        });
        this.actor.add_child(this._sheet);
    }

    _buildStatus() {
        const row = new St.BoxLayout({ style_class: 'gnex-status-row', x_expand: true });
        this._tick = new St.Label({ text: '✓', style_class: 'gnex-tick', visible: false });
        this._status = new St.Label({ style_class: 'gnex-status', x_expand: true });
        const statusText = this._status.get_clutter_text();
        statusText.set_line_wrap(true);
        statusText.set_ellipsize(Pango.EllipsizeMode.NONE);
        row.add_child(this._tick);
        row.add_child(this._status);
        this.actor.add_child(row);
    }

    _buildActions() {
        const row = new St.BoxLayout({ style_class: 'gnex-actions', x_expand: true });
        const button = (label, styleClass, onClick) => {
            const btn = new St.Button({ label, style_class: styleClass, can_focus: true });
            btn.connect('clicked', onClick);
            return btn;
        };

        this._pasteBtn = button('Use selected text', 'button flat gnex-btn', () => this._onPaste());
        this._clearBtn = button('Clear', 'button flat gnex-btn', () => this._onClear());
        this._editBtn = button('Edit', 'button flat gnex-btn', () => this._onEdit());
        this._marksBtn = button('Hide marks', 'button flat gnex-btn', () => this._onToggleMarks());
        this._submitBtn = button('Correct', 'button default gnex-btn-main', () => this._submit());
        this._copyBtn = button('Copy', 'button default gnex-btn-main', () => this._copy(this._copyBtn, this._result.correctedText));

        for (const btn of [this._pasteBtn, this._clearBtn, this._editBtn, this._marksBtn])
            row.add_child(btn);
        row.add_child(new St.Widget({ x_expand: true }));
        row.add_child(this._submitBtn);
        row.add_child(this._copyBtn);
        this.actor.add_child(row);
    }

    // Wrapped text does not report its full height inside St.ScrollView, so it is
    // set by hand. This waits for idle because 'text-changed' fires before the
    // new text is laid out.
    _queueFit() {
        if (this._fitIdleId)
            return;
        this._fitIdleId = GLib.idle_add(GLib.PRIORITY_HIGH_IDLE, () => {
            this._fitIdleId = null;
            for (const actor of this._result ? [this._resultLabel, ...this._wrapped] : [this._entry]) {
                // `width` would give the unwrapped width while a relayout is pending.
                const width = actor.get_allocation_box().get_width();
                if (!actor.mapped || width <= 0)
                    continue;
                const [, natural] = actor.get_clutter_text().get_preferred_height(width);
                actor.set_height(Math.ceil(natural));
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _scrollToCursor() {
        const adjustment = this._sheet.get_vadjustment();
        const rect = this._entry.get_clutter_text().get_cursor_rect();
        if (!adjustment || !rect)
            return;
        const top = rect.get_y();
        const bottom = top + rect.get_height();
        if (bottom > adjustment.value + adjustment.page_size)
            adjustment.value = bottom - adjustment.page_size + 8;
        else if (top < adjustment.value)
            adjustment.value = Math.max(0, top - 4);
    }

    /** Shows the controls that belong to the current state. */
    _update() {
        const busy = this._cancellable !== null;
        const done = this._result !== null;

        this._entry.visible = !done;
        this._entry.get_clutter_text().set_editable(!busy);
        this._resultLabel.visible = done;
        this._notes.visible = done && this._notes.get_n_children() > 0;

        this._submitBtn.visible = !done;
        this._submitBtn.reactive = !busy;
        this._submitBtn.can_focus = !busy;
        this._submitBtn.set_label(busy ? 'Correcting…' : 'Correct');
        this._clearBtn.set_label(busy ? 'Cancel' : 'Clear');
        const empty = !busy && !done && this._entry.get_text() === '';
        this._pasteBtn.visible = empty;
        this._clearBtn.visible = !empty || this._drafts.length > 0;

        this._copyBtn.visible = done;
        this._editBtn.visible = done;
        this._marksBtn.visible = done && this._result.count > 0;
        this._tick.visible = done;
    }

    _setStatus(text, isError = false) {
        this._status.set_text(text);
        this._status.set_style_class_name(isError ? 'gnex-status gnex-status-error' : 'gnex-status');
    }

    _showHint() {
        const length = [...this._entry.get_text()].length;
        if (length === 0)
            this._setStatus('Ctrl+Enter to correct');
        else
            this._setStatus(length === 1 ? '1 character' : `${length} characters`);
    }

    focusInput() {
        if (this._result)
            this._copyBtn.grab_key_focus();
        else
            this._entry.grab_key_focus();
    }

    async _submit() {
        if (this._cancellable || this._result)
            return;

        const text = this._entry.get_text().trim();
        if (!text) {
            this._setStatus('Type or paste some text first.', true);
            return;
        }

        const cancellable = new Gio.Cancellable();
        this._cancellable = cancellable;
        this._setStatus(`Asking ${this._grammarService.provider.name}…`);
        this._update();

        // A cancelled request must not touch the view: it may show something
        // else by now, or be destroyed.
        try {
            const { entry, saved } = await this._grammarService.fixGrammar(text, cancellable);
            if (cancellable.is_cancelled())
                return;
            this._cancellable = null;
            this._showResult(entry);
            if (!saved)
                this._setStatus(`${this._status.text.replace(/\.$/, '')}. Could not save it to your history.`);
            // While the popup is closed or shows History, focus belongs elsewhere.
            if (this.actor.mapped)
                this.focusInput();
        } catch (error) {
            if (cancellable.is_cancelled())
                return;
            console.error('[AIGrammarChecker] Error correcting text:', error);
            this._cancellable = null;
            this._update();
            this._setStatus(error.message || 'Something went wrong. Try again.', true);
            return;
        }
        this._onEntryAdded?.();
    }

    /** What is on the sheet, for restore(). */
    get state() {
        return { text: this._entry.get_text(), entry: this._result?.entry ?? null, drafts: this._drafts };
    }

    restore({ text, entry, drafts }) {
        this._drafts = drafts;
        this._entry.set_text(text);
        if (entry)
            this._showResult(entry);
    }

    _cancelRequest() {
        this._cancellable?.cancel();
        this._cancellable = null;
    }

    /**
     * Opens a saved correction on the sheet.
     * @param {object} entry
     * @param {object[]} saved - the whole history; a text that is not in it is kept as a draft
     */
    showEntry(entry, saved = [entry]) {
        this._cancelRequest();
        const text = this._entry.get_text();
        if (!this._result && text.trim() && !saved.some(e => e.originalText === text.trim()))
            this._drafts.push(text);
        this._entry.set_text(entry.originalText);
        this._showResult(entry);
    }

    _showResult(entry) {
        const { originalText, correctedText, notes } = entry;
        const segments = diffTexts(originalText, correctedText);
        const count = segments ? countChanges(segments) : 0;
        this._result = { entry, correctedText, segments, count };
        this._showMarks = true;
        this._resetCopyLabel();
        this._renderNotes(notes);
        this._renderResult();
        this._update();

        if (!segments)
            this._setStatus('Corrected. This text is too long to show marks.');
        else if (count === 0)
            this._setStatus(originalText === correctedText ? 'No changes needed' : 'Only spacing changed');
        else
            this._setStatus(count === 1 ? '1 change' : `${count} changes`);
        this._sheet.get_vadjustment().value = 0;
    }

    /** Struck words need another red on a dark theme. */
    setDark(isDark) {
        const color = isDark ? REMOVED_COLOR.dark : REMOVED_COLOR.light;
        if (color === this._removedColor)
            return;
        this._removedColor = color;
        if (!this._result)
            return;
        this._renderResult();
        for (const [label, mistake] of this._mistakeLabels)
            label.get_clutter_text().set_markup(mistakeMarkup(mistake, color));
    }

    _renderResult() {
        const { segments, correctedText } = this._result;
        this._resultLabel.get_clutter_text().set_markup(segments
            ? toPangoMarkup(segments, this._showMarks, this._removedColor)
            : escapeMarkup(correctedText));
        this._marksBtn.set_label(this._showMarks ? 'Hide marks' : 'Show marks');
        this._queueFit();
    }

    /** Explanations below the corrected text. Entries from older versions have none. */
    _renderNotes(notes) {
        this._resetCopyLabel();
        this._wrapped = [];
        this._mistakeLabels = [];
        this._notes.destroy_all_children();
        const { mistakes = [], alternatives = [], tip = '' } = notes ?? {};

        const addLabel = (parent, styleClass, markup) => {
            const label = new St.Label({ style_class: styleClass, x_expand: true });
            const text = label.get_clutter_text();
            text.set_line_wrap(true);
            text.set_line_wrap_mode(Pango.WrapMode.WORD_CHAR);
            text.set_ellipsize(Pango.EllipsizeMode.NONE);
            text.set_markup(markup);
            parent.add_child(label);
            this._wrapped.push(label);
            return label;
        };
        const addHeading = text => this._notes.add_child(new St.Label({ text, style_class: 'gnex-note-heading' }));

        if (mistakes.length > 0) {
            addHeading('Why');
            for (const mistake of mistakes) {
                const label = addLabel(this._notes, 'gnex-note', mistakeMarkup(mistake, this._removedColor));
                this._mistakeLabels.push([label, mistake]);
            }
        }
        if (alternatives.length > 0) {
            addHeading('You could also say');
            for (const alternative of alternatives) {
                const row = new St.BoxLayout({ style_class: 'gnex-alternative', x_expand: true });
                addLabel(row, 'gnex-note', escapeMarkup(alternative));
                const copyBtn = new St.Button({
                    label: 'Copy',
                    style_class: 'button gnex-sheet-btn',
                    can_focus: true,
                    y_align: Clutter.ActorAlign.START,
                });
                copyBtn.connect('clicked', () => this._copy(copyBtn, alternative));
                copyBtn.connect('key-focus-in', () => ensureActorVisibleInScrollView(this._sheet, copyBtn));
                row.add_child(copyBtn);
                this._notes.add_child(row);
            }
        }
        if (tip) {
            addHeading('Tip');
            addLabel(this._notes, 'gnex-note', escapeMarkup(tip));
        }
    }

    _onToggleMarks() {
        this._showMarks = !this._showMarks;
        this._renderResult();
    }

    _onEdit() {
        this._result = null;
        this._update();
        this._showHint();
        this._queueFit();
        this.focusInput();
    }

    _onClear() {
        if (this._cancellable) {
            this._cancelRequest(); // keeps the typed text
        } else {
            this._result = null;
            this._entry.set_text(this._drafts.pop() ?? '');
            this._sheet.get_vadjustment().value = 0;
        }
        this._update();
        this._showHint();
        this.focusInput();
    }

    /** Reads the selected or copied text. Only on a click, because it may be private. */
    async _onPaste() {
        const clipboard = St.Clipboard.get_default();
        for (const type of [St.ClipboardType.PRIMARY, St.ClipboardType.CLIPBOARD]) {
            const text = await new Promise(resolve => clipboard.get_text(type, (_clipboard, content) => resolve(content)));
            if (this._destroyed || !this._pasteBtn.visible)
                return; // something else is on the sheet by now
            if (text?.trim()) {
                this._entry.set_text(text.trim());
                this.focusInput();
                return;
            }
        }
        this._setStatus('Select or copy some text first.', true);
    }

    _copy(button, text) {
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);
        this._resetCopyLabel();
        button.set_label('Copied');
        this._copiedBtn = button;
        this._resetCopyTimeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
            this._resetCopyTimeoutId = null;
            this._resetCopyLabel();
            return GLib.SOURCE_REMOVE;
        });
    }

    _resetCopyLabel() {
        if (this._resetCopyTimeoutId) {
            GLib.source_remove(this._resetCopyTimeoutId);
            this._resetCopyTimeoutId = null;
        }
        this._copiedBtn?.set_label('Copy');
        this._copiedBtn = null;
    }

    destroy() {
        this._destroyed = true;
        this._cancelRequest();
        this._resetCopyLabel();
        if (this._fitIdleId) {
            GLib.source_remove(this._fitIdleId);
            this._fitIdleId = null;
        }
    }
}
