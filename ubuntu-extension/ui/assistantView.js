import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';

export class AssistantView {
    constructor(grammarService, onEntryAdded = null) {
        this._grammarService = grammarService;
        this._onEntryAdded = onEntryAdded;
        this._lastCorrectedText = '';
        this._lastChangesInfo = null;
        this._isLoading = false;
        this._resetCopyTimeoutId = null;

        // Clean container without nested scroll conflicts
        this.actor = new St.BoxLayout({
            vertical: true,
            style_class: 'grammar-input-box',
            x_expand: true,
            y_expand: true,
        });

        this._buildUI();
    }

    _buildUI() {
        // --- Input Section (Scrollable on overflow) ---
        this._entryScroll = new St.ScrollView({
            style_class: 'grammar-entry-scroll',
            x_expand: true,
        });
        this._entryScroll.set_policy(St.PolicyType.NEVER, St.PolicyType.AUTOMATIC);
        this._entryScroll.set_overlay_scrollbars(false);

        const entryBox = new St.BoxLayout({
            vertical: true,
            x_expand: true,
            y_align: Clutter.ActorAlign.START,
        });

        this._entry = new St.Entry({
            hint_text: 'Paste or type text to check and fix (Ctrl+Enter to submit)...',
            style_class: 'grammar-text-entry',
            can_focus: true,
            x_expand: true,
            y_align: Clutter.ActorAlign.START,
        });

        const clutterText = this._entry.get_clutter_text();
        clutterText.set_single_line_mode(false);
        clutterText.set_line_wrap(true);
        clutterText.set_activatable(false);
        clutterText.set_y_align(Clutter.ActorAlign.START);

        clutterText.connect('key-press-event', (actor, event) => {
            const symbol = event.get_key_symbol();
            const state = event.get_state();
            const isControl = (state & Clutter.ModifierType.CONTROL_MASK) !== 0;

            if (isControl && (symbol === Clutter.KEY_Return || symbol === Clutter.KEY_KP_Enter)) {
                this._onSubmit().catch(err => console.error('[GrammarAssistant] _onSubmit error:', err));
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });

        // Dynamic height calculation so St.ScrollView detects wrapped text and activates vertical scrollbar
        const updateEntryHeight = () => {
            const width = this._entry.width > 20 ? this._entry.width : 440;
            const [, natH] = clutterText.get_preferred_height(width);
            const targetH = Math.max(85, natH + 10);
            this._entry.set_height(targetH);
            entryBox.set_height(targetH);
        };

        clutterText.connect('text-changed', () => {
            const length = clutterText.get_text().length;
            this._charCountLabel.set_text(length > 0 ? `${length} chars` : '');
            updateEntryHeight();
        });

        this._entry.connect('notify::width', () => updateEntryHeight());

        // Keep scrollview viewport tracking cursor position when typing
        clutterText.connect('cursor-changed', () => {
            try {
                const vadj = this._entryScroll.get_vadjustment();
                if (!vadj) return;
                const rect = clutterText.get_cursor_rect();
                if (!rect) return;
                const cursorY = typeof rect.get_y === 'function' ? rect.get_y() : (rect.origin ? rect.origin.y : 0);
                const lineHeight = typeof rect.get_height === 'function' ? rect.get_height() : (rect.size ? rect.size.height : 18);
                const currentVal = vadj.get_value();
                const pageSize = vadj.get_page_size();
                if (cursorY + lineHeight > currentVal + pageSize) {
                    vadj.set_value(cursorY + lineHeight - pageSize + 8);
                } else if (cursorY < currentVal) {
                    vadj.set_value(Math.max(0, cursorY - 4));
                }
            } catch (e) {
                // Ignore cursor scroll errors gracefully
            }
        });

        // Sync focus styling to container
        clutterText.connect('notify::has-focus', () => {
            if (clutterText.has_focus) {
                this._entryScroll.add_style_pseudo_class('focus');
                this._entryScroll.add_style_class_name('grammar-entry-focused');
            } else {
                this._entryScroll.remove_style_pseudo_class('focus');
                this._entryScroll.remove_style_class_name('grammar-entry-focused');
            }
        });

        // Forward clicks anywhere in the scroll view container to the text entry
        this._entryScroll.connect('button-press-event', () => {
            this._entry.grab_key_focus();
            return Clutter.EVENT_PROPAGATE;
        });

        entryBox.add_child(this._entry);
        this._entryScroll.set_child(entryBox);
        this.actor.add_child(this._entryScroll);

        // --- Action Row ---
        const actionRow = new St.BoxLayout({
            style_class: 'grammar-action-row',
            x_expand: true,
        });

        this._submitBtn = new St.Button({
            label: 'Fix Grammar',
            style_class: 'grammar-submit-btn',
            can_focus: true,
        });
        this._submitBtn.connect('clicked', () => {
            this._onSubmit().catch(err => console.error('[GrammarAssistant] _onSubmit error:', err));
        });
        actionRow.add_child(this._submitBtn);

        this._clearBtn = new St.Button({
            label: 'Clear',
            style_class: 'grammar-clear-btn',
            can_focus: true,
        });
        this._clearBtn.connect('clicked', () => this._onClear());
        actionRow.add_child(this._clearBtn);

        this._charCountLabel = new St.Label({
            text: '',
            style_class: 'grammar-status-info',
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
            x_align: Clutter.ActorAlign.END,
        });
        actionRow.add_child(this._charCountLabel);

        this.actor.add_child(actionRow);

        // --- Status / Error Label ---
        this._statusLabel = new St.Label({
            text: '',
            style_class: 'grammar-status-info',
            visible: false,
        });
        this.actor.add_child(this._statusLabel);

        // ==========================================
        // Output Container
        // ==========================================
        this._outputContainer = new St.BoxLayout({
            vertical: true,
            style_class: 'grammar-output-container',
            visible: false,
            x_expand: true,
        });

        // 1. Dedicated Corrected Text Card (Collapsible, uncollapsed by default)
        this._correctedCard = new St.BoxLayout({
            vertical: true,
            style_class: 'grammar-corrected-card',
            x_expand: true,
        });

        const correctedHeader = new St.BoxLayout({
            style_class: 'grammar-corrected-header',
            x_expand: true,
        });

        this._correctedToggleBtn = new St.Button({
            label: '▾ Corrected Text',
            style_class: 'grammar-corrected-toggle-btn',
            can_focus: true,
            x_expand: true,
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._correctedToggleBtn.connect('clicked', () => this._toggleCorrectedCard());
        if (this._correctedToggleBtn.label_actor) {
            const ct = this._correctedToggleBtn.label_actor.get_clutter_text();
            if (ct) {
                ct.set_ellipsize(Pango.EllipsizeMode.NONE);
                ct.set_line_wrap(false);
            }
        }
        correctedHeader.add_child(this._correctedToggleBtn);

        this._copyBtn = new St.Button({
            label: 'Copy',
            style_class: 'grammar-copy-btn',
            can_focus: true,
            x_expand: false,
            x_align: Clutter.ActorAlign.END,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._copyBtn.connect('clicked', () => this._onCopy());
        correctedHeader.add_child(this._copyBtn);

        this._correctedCard.add_child(correctedHeader);

        // Corrected text body with scroll view
        this._correctedBodyBox = new St.BoxLayout({
            vertical: true,
            x_expand: true,
            visible: true, // Uncollapsed by default
        });

        this._correctedScroll = new St.ScrollView({
            style_class: 'grammar-corrected-scroll',
            x_expand: true,
        });
        this._correctedScroll.set_policy(St.PolicyType.NEVER, St.PolicyType.AUTOMATIC);

        const resultBox = new St.BoxLayout({
            vertical: true,
            x_expand: true,
        });

        this._resultText = new St.Label({
            text: '',
            style_class: 'grammar-result-text',
            x_expand: true,
        });
        this._resultText.get_clutter_text().set_line_wrap(true);
        resultBox.add_child(this._resultText);
        this._correctedScroll.set_child(resultBox);

        this._correctedBodyBox.add_child(this._correctedScroll);
        this._correctedCard.add_child(this._correctedBodyBox);
        this._outputContainer.add_child(this._correctedCard);

        // 2. Collapsible Changes Section (Scrollable on overflow)
        this._changesSection = new St.BoxLayout({
            vertical: true,
            style_class: 'grammar-input-box',
            x_expand: true,
        });

        this._expanderBtn = new St.Button({
            label: '▸ View Changes',
            style_class: 'grammar-expander-btn',
            can_focus: true,
            x_expand: true,
        });
        this._expanderBtn.connect('clicked', () => this._toggleChangesExpander());
        this._changesSection.add_child(this._expanderBtn);

        // Changes scroll view
        this._changesScroll = new St.ScrollView({
            style_class: 'grammar-changes-scroll',
            x_expand: true,
            visible: false, // Collapsed by default
        });
        this._changesScroll.set_policy(St.PolicyType.NEVER, St.PolicyType.AUTOMATIC);

        this._changesContentBox = new St.BoxLayout({
            vertical: true,
            style_class: 'grammar-changes-panel',
            x_expand: true,
        });
        this._changesScroll.set_child(this._changesContentBox);
        this._changesSection.add_child(this._changesScroll);

        this._outputContainer.add_child(this._changesSection);
        this.actor.add_child(this._outputContainer);
    }

    focusInput() {
        if (this._entry) {
            this._entry.grab_key_focus();
        }
    }

    async _onSubmit() {
        if (this._isLoading) return;

        const text = this._entry.get_text().trim();
        if (!text) {
            this._showStatus('Please enter some text to correct.', true);
            return;
        }

        this._setLoading(true);
        this._showStatus('Contacting Gemini and proofreading text...', false);

        try {
            const result = await this._grammarService.fixGrammar(text);

            this._lastCorrectedText = result.correctedText;
            this._resultText.set_text(result.correctedText);

            // Corrected Text Card is uncollapsed by default
            this._correctedBodyBox.visible = true;
            this._correctedToggleBtn.set_label('▾ Corrected Text');
            if (this._correctedToggleBtn.label_actor) {
                const ct = this._correctedToggleBtn.label_actor.get_clutter_text();
                if (ct) {
                    ct.set_ellipsize(Pango.EllipsizeMode.NONE);
                    ct.set_line_wrap(false);
                }
            }

            // Parse and configure collapsible changes
            this._renderChanges(result.changes);

            this._outputContainer.visible = true;
            this._statusLabel.visible = false;

            if (this._onEntryAdded) {
                this._onEntryAdded();
            }
        } catch (error) {
            console.error('[GrammarAssistant] Error fixing text:', error);
            this._showStatus(error.message || 'An unexpected error occurred.', true);
        } finally {
            this._setLoading(false);
        }
    }

    _toggleCorrectedCard() {
        const isNowVisible = !this._correctedBodyBox.visible;
        this._correctedBodyBox.visible = isNowVisible;
        this._correctedToggleBtn.set_label(isNowVisible ? '▾ Corrected Text' : '▸ Corrected Text');
        if (this._correctedToggleBtn.label_actor) {
            const ct = this._correctedToggleBtn.label_actor.get_clutter_text();
            if (ct) {
                ct.set_ellipsize(Pango.EllipsizeMode.NONE);
                ct.set_line_wrap(false);
            }
        }
    }

    _renderChanges(rawChanges) {
        this._changesContentBox.destroy_all_children();
        this._changesScroll.visible = false; // Collapsed by default

        const parsed = this._parseChangesText(rawChanges);
        this._lastChangesInfo = parsed;

        if (parsed.type === 'table' && parsed.rows.length > 0) {
            const count = parsed.rows.length;
            this._baseExpanderLabel = `View ${count} ${count === 1 ? 'Change' : 'Changes'} Made`;
            this._expanderBtn.set_label(`▸ ${this._baseExpanderLabel}`);
            this._expanderBtn.visible = true;

            for (const row of parsed.rows) {
                const rowBox = new St.BoxLayout({
                    vertical: false,
                    style_class: 'grammar-change-row',
                    x_expand: true,
                });

                const origLabel = new St.Label({
                    text: `“${row.original}”`,
                    style_class: 'grammar-change-orig',
                });
                origLabel.get_clutter_text().set_line_wrap(true);
                rowBox.add_child(origLabel);

                const arrowLabel = new St.Label({
                    text: ' ➔ ',
                    style_class: 'grammar-change-arrow',
                });
                rowBox.add_child(arrowLabel);

                const corrLabel = new St.Label({
                    text: `“${row.corrected}”`,
                    style_class: 'grammar-change-corr',
                    x_expand: true,
                });
                corrLabel.get_clutter_text().set_line_wrap(true);
                rowBox.add_child(corrLabel);

                this._changesContentBox.add_child(rowBox);
            }
        } else if (parsed.type === 'no_errors') {
            this._baseExpanderLabel = 'No errors found (text is correct)';
            this._expanderBtn.set_label(`✓ ${this._baseExpanderLabel}`);
            this._expanderBtn.visible = true;

            const noErrorsLabel = new St.Label({
                text: 'All grammar, spelling, and phrasing look sound!',
                style_class: 'grammar-no-errors-label',
            });
            this._changesContentBox.add_child(noErrorsLabel);
        } else if (parsed.content && parsed.content.trim()) {
            this._baseExpanderLabel = 'View Changes Summary';
            this._expanderBtn.set_label(`▸ ${this._baseExpanderLabel}`);
            this._expanderBtn.visible = true;

            const textLabel = new St.Label({
                text: parsed.content,
                style_class: 'grammar-status-info',
            });
            textLabel.get_clutter_text().set_line_wrap(true);
            this._changesContentBox.add_child(textLabel);
        } else {
            this._expanderBtn.visible = false;
        }
    }

    _parseChangesText(text) {
        if (!text || !text.trim()) {
            return { type: 'empty', rows: [] };
        }

        if (text.toLowerCase().includes('no errors found')) {
            return { type: 'no_errors', rows: [] };
        }

        const lines = text.split('\n').map(l => l.trim()).filter(l => l.startsWith('|'));
        if (lines.length >= 3) {
            const rows = [];
            for (let i = 2; i < lines.length; i++) {
                const parts = lines[i].split('|');
                if (parts.length >= 3) {
                    const orig = parts[1].trim();
                    const corr = parts[2].trim();
                    if (orig && corr && orig !== 'Original' && !orig.startsWith('---')) {
                        rows.push({ original: orig, corrected: corr });
                    }
                }
            }
            if (rows.length > 0) {
                return { type: 'table', rows };
            }
        }

        return { type: 'text', content: text.trim() };
    }

    _toggleChangesExpander() {
        const isNowVisible = !this._changesScroll.visible;
        this._changesScroll.visible = isNowVisible;

        if (this._baseExpanderLabel) {
            const prefix = isNowVisible ? '▾ Hide' : '▸';
            const labelText = isNowVisible
                ? `${prefix} Changes`
                : `${prefix} ${this._baseExpanderLabel}`;
            this._expanderBtn.set_label(labelText);
        }
    }

    _onClear() {
        this._entry.set_text('');
        this._outputContainer.visible = false;
        this._changesScroll.visible = false;
        this._statusLabel.visible = false;
        this._charCountLabel.set_text('');
        this._lastCorrectedText = '';
        this._entry.set_height(85);
        const vadj = this._entryScroll.get_vadjustment();
        if (vadj) vadj.set_value(0);
        this.focusInput();
    }

    _onCopy() {
        if (!this._lastCorrectedText) return;

        const clipboard = St.Clipboard.get_default();
        clipboard.set_text(St.ClipboardType.CLIPBOARD, this._lastCorrectedText);

        this._copyBtn.set_label('Copied!');

        if (this._resetCopyTimeoutId) {
            GLib.source_remove(this._resetCopyTimeoutId);
            this._resetCopyTimeoutId = null;
        }

        this._resetCopyTimeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
            this._copyBtn.set_label('Copy');
            this._resetCopyTimeoutId = null;
            return GLib.SOURCE_REMOVE;
        });
    }

    _showStatus(message, isError) {
        this._statusLabel.set_text(message);
        this._statusLabel.set_style_class_name(isError ? 'grammar-status-error' : 'grammar-status-info');
        this._statusLabel.visible = true;
    }

    _setLoading(loading) {
        this._isLoading = loading;
        this._submitBtn.reactive = !loading;
        this._submitBtn.can_focus = !loading;
        this._submitBtn.set_label(loading ? 'Fixing...' : 'Fix Grammar');
    }

    destroy() {
        if (this._resetCopyTimeoutId) {
            GLib.source_remove(this._resetCopyTimeoutId);
            this._resetCopyTimeoutId = null;
        }
    }
}
