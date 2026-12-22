import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Pango from 'gi://Pango';

/** Shown instead of the sheet until the chosen AI service has a key. */
export class SetupView {
    /**
     * @param {GrammarService} grammarService
     * @param {object} actions
     * @param {() => void} actions.onSaved
     * @param {(url: string) => void} actions.onOpenUrl
     * @param {() => void} actions.onOpenSettings
     */
    constructor(grammarService, { onSaved, onOpenUrl, onOpenSettings }) {
        this._grammarService = grammarService;
        this._onSaved = onSaved;
        this._cancellable = null; // set while a key is checked

        this.actor = new St.BoxLayout({ vertical: true, style_class: 'gnex-view', x_expand: true, visible: false });
        const card = new St.BoxLayout({ vertical: true, style_class: 'gnex-setup', x_expand: true });
        this.actor.add_child(card);

        this._title = this._addLabel(card, 'gnex-setup-title');
        this._addLabel(card, 'gnex-note', 'You need a free key once. It takes about 2 minutes.');

        this._stepOne = this._addLabel(card, 'gnex-note');
        this._getBtn = this._createButton('Get free key', 'button gnex-sheet-btn', () => onOpenUrl(this._grammarService.provider.keyUrl));
        this._getBtn.x_align = Clutter.ActorAlign.START;
        card.add_child(this._getBtn);

        this._addLabel(card, 'gnex-note', '2. Copy the key and paste it here.');
        this._entry = new St.PasswordEntry({
            hint_text: 'Paste your key',
            accessible_name: 'API key',
            style_class: 'gnex-setup-entry',
            can_focus: true,
            x_expand: true,
        });
        this._entry.clutter_text.connect('activate', () => this._save());
        card.add_child(this._entry);
        this._privacy = this._addLabel(card, 'gnex-setup-privacy');

        this._status = this._addLabel(this.actor, 'gnex-status');

        const row = new St.BoxLayout({ style_class: 'gnex-actions', x_expand: true });
        row.add_child(this._createButton('Use another service', 'button flat gnex-btn', onOpenSettings));
        row.add_child(new St.Widget({ x_expand: true }));
        this._saveBtn = this._createButton('Save and start', 'button default gnex-btn-main', () => this._save());
        row.add_child(this._saveBtn);
        this.actor.add_child(row);
    }

    _addLabel(parent, styleClass, text = '') {
        const label = new St.Label({ text, style_class: styleClass, x_expand: true });
        label.clutter_text.set({ line_wrap: true, ellipsize: Pango.EllipsizeMode.NONE });
        parent.add_child(label);
        return label;
    }

    _createButton(label, styleClass, onClick) {
        const button = new St.Button({ label, style_class: styleClass, can_focus: true });
        button.connect('clicked', onClick);
        return button;
    }

    _setStatus(text, isError = false) {
        this._status.text = text;
        this._status.style_class = isError ? 'gnex-status gnex-status-error' : 'gnex-status';
    }

    /** Shows the texts for the service chosen in Settings. */
    refresh() {
        const { name, privacyNote } = this._grammarService.provider;
        this._title.text = `Connect ${name}`;
        this._stepOne.text = `1. Sign in to ${name} and create a key.`;
        this._privacy.text = privacyNote;
        if (!this._cancellable)
            this._setStatus('Your key is saved encrypted on this computer.');
    }

    focusInput() {
        this._entry.grab_key_focus();
    }

    async _save() {
        if (this._cancellable)
            return;
        const key = this._entry.text.trim();
        if (!key) {
            this._setStatus('Paste your key first.', true);
            return;
        }

        const cancellable = new Gio.Cancellable();
        this._cancellable = cancellable;
        this._setStatus('Checking your key…');
        try {
            await this._grammarService.saveKey(key, cancellable);
            if (cancellable.is_cancelled())
                return;
            this._entry.text = '';
            this._onSaved();
        } catch (error) {
            if (cancellable.is_cancelled())
                return;
            this._setStatus(error.message, true);
        }
        this._cancellable = null;
    }

    destroy() {
        this._cancellable?.cancel();
    }
}
