import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Pango from 'gi://Pango';

import { createVerticalBox } from './verticalBox.js';

/** Shown instead of the sheet until the chosen AI service can be used. */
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
        this._onOpenUrl = onOpenUrl;
        this._cancellable = null; // set while a key is checked, or while waiting for the browser
        this._saving = false;

        this.actor = createVerticalBox({ style_class: 'gnex-view', x_expand: true, visible: false });
        const card = createVerticalBox({ style_class: 'gnex-setup', x_expand: true });
        this.actor.add_child(card);

        this._title = this._addLabel(card, 'gnex-setup-title');
        this._intro = this._addLabel(card, 'gnex-note');
        this._getBtn = this._createButton('', 'button gnex-sheet-btn', () => {
            const { provider } = this._grammarService;
            if (provider.canSignIn)
                this._signIn();
            else if (provider.keyUrl)
                this._onOpenUrl(provider.keyUrl);
            else
                onOpenSettings();
        });
        this._getBtn.x_align = Clutter.ActorAlign.START;
        card.add_child(this._getBtn);

        this._pasteLabel = this._addLabel(card, 'gnex-note');
        this._entry = new St.PasswordEntry({
            hint_text: 'Paste your key',
            accessible_name: 'API key',
            style_class: 'gnex-setup-entry',
            can_focus: true,
            x_expand: true,
        });
        this._entry.clutter_text.connect('activate', () => this._save());
        card.add_child(this._entry);
        this._note = this._addLabel(card, 'gnex-setup-privacy');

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
        const { name, note, keyUrl, canSignIn } = this._grammarService.provider;
        const usesKey = keyUrl !== '';
        if (canSignIn) {
            this._title.text = `Connect ${name}`;
            this._intro.text = 'Sign in once to get your own key. A free account is enough.';
            this._getBtn.label = `Sign in with ${name}`;
            this._pasteLabel.text = 'Or paste a key you already have:';
        } else if (usesKey) {
            this._title.text = `Connect ${name}`;
            this._intro.text = `1. Sign in to ${name} and create a key. It takes about 2 minutes.`;
            this._getBtn.label = 'Get key';
            this._pasteLabel.text = '2. Copy the key and paste it here.';
        } else {
            this._title.text = 'Connect your own AI service';
            this._intro.text = 'Add its address and model in Settings.';
            this._getBtn.label = 'Open Settings';
        }
        for (const actor of [this._pasteLabel, this._entry, this._saveBtn])
            actor.visible = usesKey;
        // The main step gets the accent colour.
        this._getBtn.style_class = canSignIn ? 'button default gnex-btn-main' : 'button gnex-sheet-btn';
        this._saveBtn.style_class = canSignIn ? 'button gnex-btn' : 'button default gnex-btn-main';
        this._note.text = note;
        if (!this._cancellable)
            this._setStatus(usesKey ? 'Your key is saved encrypted on this computer.' : '');
    }

    focusInput() {
        (this._entry.visible && !this._grammarService.provider.canSignIn ? this._entry : this._getBtn).grab_key_focus();
    }

    /** Runs one task at a time. A new one ends a sign-in that is still waiting for the browser. */
    async _run(status, task) {
        this._cancellable?.cancel();
        const cancellable = new Gio.Cancellable();
        this._cancellable = cancellable;
        this._setStatus(status);
        let failure = null;
        try {
            await task(cancellable);
        } catch (error) {
            failure = error;
        }
        if (cancellable.is_cancelled())
            return;
        this._cancellable = null;
        if (failure) {
            this._setStatus(failure.message, true);
        } else {
            this._entry.text = '';
            this._onSaved();
        }
    }

    _signIn() {
        if (this._saving)
            return;
        this._run('Waiting for your answer in the browser…',
            cancellable => this._grammarService.signIn(this._onOpenUrl, cancellable));
    }

    async _save() {
        if (this._saving)
            return;
        const key = this._entry.text.trim();
        if (!key) {
            this._setStatus('Paste your key first.', true);
            return;
        }
        this._saving = true;
        await this._run('Checking your key…', cancellable => this._grammarService.saveKey(key, cancellable));
        this._saving = false;
    }

    destroy() {
        this._cancellable?.cancel();
    }
}
