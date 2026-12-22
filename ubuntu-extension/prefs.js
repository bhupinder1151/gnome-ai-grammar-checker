import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk?version=4.0';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';

import { SecretService } from './lib/secretService.js';
import { AIProviderFactory } from './lib/providers/providerFactory.js';
import { GEMINI_MODELS } from './lib/providers/geminiProvider.js';
import { AUTOMATIC } from './lib/providers/openRouterProvider.js';
import { HistoryService } from './lib/historyService.js';

// Plain text, so that <, > and & in a message are shown as they are.
const showToast = (window, title) => window.add_toast(new Adw.Toast({
    title,
    use_markup: false,
    priority: Adw.ToastPriority.HIGH, // replaces the previous message instead of waiting for it
}));

export default class GrammarCheckerPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const secretService = new SecretService();
        const { providers } = new AIProviderFactory();
        const historyService = new HistoryService();

        window.set_default_size(620, 740);

        // --- Page: General Settings ---
        const page = new Adw.PreferencesPage({
            title: 'General',
            icon_name: 'accessories-text-editor-symbolic',
        });
        window.add(page);

        // AI service
        const serviceGroup = new Adw.PreferencesGroup({
            title: 'AI Service',
            description: 'Your text is sent only to the service you choose here, and only when you ask for a correction.',
        });
        serviceGroup.add(this._createChoiceRow(settings, 'active-provider', {
            title: 'Service',
            choices: providers.map(provider => [provider.id, provider.name]),
        }));
        page.add(serviceGroup);

        const [gemini, openRouter] = ['gemini', 'openrouter'].map(id => providers.find(p => p.id === id));
        page.add(this._createProviderGroup(window, settings, secretService, gemini, {
            description: `Get a key at aistudio.google.com. ${gemini.privacyNote}`,
            modelRow: this._createChoiceRow(settings, 'gemini-model', {
                title: 'Model',
                subtitle: 'Flash Lite is cheapest',
                choices: GEMINI_MODELS.map(id => [id, id]),
            }),
        }));
        page.add(this._createProviderGroup(window, settings, secretService, openRouter, {
            description: `Get a key at openrouter.ai/keys. ${openRouter.privacyNote}`,
            modelRow: this._createOpenRouterModelRow(window, settings, openRouter),
        }));

        // Corrections
        const correctionsGroup = new Adw.PreferencesGroup({ title: 'Corrections' });
        correctionsGroup.add(this._createChoiceRow(settings, 'writing-style', {
            title: 'Writing Style',
            choices: [
                ['workplace', 'Simple workplace English'],
                ['original', 'Keep my own tone'],
            ],
        }));
        const explainRow = new Adw.SwitchRow({
            title: 'Explain My Mistakes',
            subtitle: 'Show why each change was made, more natural options and a tip',
        });
        settings.bind('explain-mistakes', explainRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        correctionsGroup.add(explainRow);
        page.add(correctionsGroup);

        // Configurable Keyboard Shortcut
        const shortcutGroup = new Adw.PreferencesGroup({
            title: 'Keyboard Shortcut',
            description: 'Set a custom global shortcut to open the popup. Examples: &lt;Super&gt;&lt;Alt&gt;g, &lt;Control&gt;&lt;Alt&gt;g',
        });

        const currentShortcuts = settings.get_strv('shortcut-toggle');
        const activeShortcut = currentShortcuts.length > 0 ? currentShortcuts[0] : '<Super><Alt>g';

        const shortcutEntryRow = new Adw.EntryRow({
            title: 'Toggle Popup Shortcut',
            text: activeShortcut,
        });

        const shortcutActionsBox = new Gtk.Box({
            orientation: Gtk.Orientation.HORIZONTAL,
            spacing: 8,
            valign: Gtk.Align.CENTER,
        });

        const resetShortcutBtn = new Gtk.Button({
            label: 'Reset',
            tooltip_text: 'Reset shortcut to <Super><Alt>g',
        });

        resetShortcutBtn.connect('clicked', () => {
            shortcutEntryRow.set_text('<Super><Alt>g');
            settings.set_strv('shortcut-toggle', ['<Super><Alt>g']);
            showToast(window, 'Shortcut reset to <Super><Alt>g');
        });

        shortcutActionsBox.append(resetShortcutBtn);
        shortcutEntryRow.add_suffix(shortcutActionsBox);

        // Validate and apply shortcut changes
        shortcutEntryRow.connect('changed', () => {
            const [parsed, key, mods] = Gtk.accelerator_parse(shortcutEntryRow.get_text().trim());
            // Without Ctrl, Alt or Super, the shortcut would block a normal key everywhere.
            const strong = Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.ALT_MASK | Gdk.ModifierType.SUPER_MASK;
            const isFunctionKey = key >= Gdk.KEY_F1 && key <= Gdk.KEY_F35;
            const valid = parsed && key !== 0 && ((mods & strong) !== 0 || isFunctionKey);

            if (valid) {
                shortcutEntryRow.remove_css_class('error');
                settings.set_strv('shortcut-toggle', [Gtk.accelerator_name(key, mods)]);
            } else {
                shortcutEntryRow.add_css_class('error');
            }
        });

        shortcutGroup.add(shortcutEntryRow);
        page.add(shortcutGroup);

        // Local History & Privacy
        const historyGroup = new Adw.PreferencesGroup({
            title: 'Local History and Privacy',
            description: 'Your text and corrections are stored locally and privately on your computer.',
        });

        const historyPath = GLib.build_filenamev([GLib.get_user_data_dir(), 'grammar-assistant', 'history.json']);
        const locationRow = new Adw.ActionRow({
            title: 'History File Location',
            subtitle: historyPath,
        });
        historyGroup.add(locationRow);

        const limitRow = new Adw.SpinRow({
            title: 'Corrections to Keep',
            subtitle: 'Older ones are deleted when you add a new one',
            adjustment: new Gtk.Adjustment({ lower: 1, upper: 1000, step_increment: 10, page_increment: 100 }),
        });
        settings.bind('history-max-items', limitRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        historyGroup.add(limitRow);

        const historyRow = new Adw.ActionRow({
            title: 'Clear Local History',
            subtitle: 'Permanently remove all locally cached grammar corrections',
        });

        const clearHistoryBtn = new Gtk.Button({
            label: 'Clear All History',
            css_classes: ['destructive-action'],
            valign: Gtk.Align.CENTER,
        });

        clearHistoryBtn.connect('clicked', () => {
            const dialog = new Adw.MessageDialog({
                transient_for: window,
                modal: true,
                heading: 'Clear all history?',
                body: 'All saved corrections will be deleted. You cannot undo this.',
            });
            dialog.add_response('cancel', 'Cancel');
            dialog.add_response('clear', 'Clear');
            dialog.set_response_appearance('clear', Adw.ResponseAppearance.DESTRUCTIVE);
            dialog.connect('response', async (_dialog, response) => {
                if (response !== 'clear')
                    return;
                try {
                    await historyService.clear();
                    showToast(window, 'History cleared.');
                } catch (err) {
                    showToast(window, `Could not clear the history: ${err.message}`);
                }
            });
            dialog.present();
        });

        historyRow.add_suffix(clearHistoryBtn);
        historyGroup.add(historyRow);

        page.add(historyGroup);

        // About & Credits
        const aboutGroup = new Adw.PreferencesGroup({
            title: 'About',
            description: 'AI-powered grammar and clarity enhancement for Ubuntu desktop.',
        });

        const appRow = new Adw.ActionRow({
            title: this.metadata.name,
            subtitle: `Version ${this.metadata.version ?? 'in development'}`,
        });
        aboutGroup.add(appRow);

        const creditsRow = new Adw.ActionRow({
            title: 'Made using AI and me',
            subtitle: 'Bhupinder Singh',
        });
        aboutGroup.add(creditsRow);

        page.add(aboutGroup);
    }

    /** A drop-down for a string setting. `choices` holds [value, label] pairs. */
    _createChoiceRow(settings, key, { title, subtitle = '', choices }) {
        const row = new Adw.ComboRow({ title, subtitle });
        // The standard menu cuts names after about 20 letters.
        row.set_factory(this._createChoiceFactory({ max_width_chars: 32, ellipsize: Pango.EllipsizeMode.END }));
        row.set_list_factory(this._createChoiceFactory({}, row));
        let values = [];
        let loading = false;
        row.setChoices = newChoices => {
            const current = settings.get_string(key);
            // Keep a saved value that is not in the list.
            if (!newChoices.some(([value]) => value === current))
                newChoices = [...newChoices, [current, current]];
            loading = true;
            values = newChoices.map(([value]) => value);
            row.set_model(Gtk.StringList.new(newChoices.map(([, label]) => label)));
            row.set_selected(values.indexOf(current));
            loading = false;
        };
        row.setChoices(choices);
        row.connect('notify::selected', () => {
            if (!loading && values[row.selected] !== undefined)
                settings.set_string(key, values[row.selected]);
        });
        return row;
    }

    /** Shows a choice as text, with a tick at the selected one if `row` is given. */
    _createChoiceFactory(labelProperties, row = null) {
        const factory = new Gtk.SignalListItemFactory();
        const handlers = new Map();
        factory.connect('setup', (_factory, item) => {
            const box = new Gtk.Box({ spacing: 6 });
            box.append(new Gtk.Label({ xalign: 0, ...labelProperties }));
            if (row)
                box.append(new Gtk.Image({ icon_name: 'object-select-symbolic' }));
            item.set_child(box);
        });
        factory.connect('bind', (_factory, item) => {
            const label = item.get_child().get_first_child();
            label.set_label(item.get_item().get_string());
            if (!row)
                return;
            const showTick = () => label.get_next_sibling().set_opacity(row.selected === item.get_position() ? 1 : 0);
            handlers.set(item, row.connect('notify::selected', showTick));
            showTick();
        });
        factory.connect('unbind', (_factory, item) => {
            if (handlers.has(item))
                row.disconnect(handlers.get(item));
            handlers.delete(item);
        });
        return factory;
    }

    _createOpenRouterModelRow(window, settings, provider) {
        const automatic = [AUTOMATIC, 'Automatic (free)'];
        const row = this._createChoiceRow(settings, 'openrouter-model', {
            title: 'Model',
            subtitle: 'Single models are often busy',
            choices: [automatic],
        });
        // The list changes often, so it is loaded when asked for.
        const loadBtn = new Gtk.Button({ label: 'Load List', valign: Gtk.Align.CENTER });
        loadBtn.connect('clicked', async () => {
            loadBtn.set_sensitive(false);
            try {
                const models = await provider.fetchFreeModels();
                row.setChoices([automatic, ...models.map(id => [id, id])]);
                showToast(window, models.length === 1 ? '1 free model available' : `${models.length} free models available`);
            } catch (err) {
                showToast(window, err.message);
            } finally {
                loadBtn.set_sensitive(true);
            }
        });
        row.add_suffix(loadBtn);
        return row;
    }

    /** API key and model of one AI service. */
    _createProviderGroup(window, settings, secretService, provider, { description, modelRow }) {
        const group = new Adw.PreferencesGroup({ title: provider.name, description });

        const keyRow = new Adw.PasswordEntryRow({ title: `${provider.name} API Key` });
        secretService.getApiKey(provider.id).then(key => {
            if (key && !keyRow.get_text())
                keyRow.set_text(key);
        }).catch(err => console.error('[AIGrammarChecker] Error reading the API key:', err));
        group.add(keyRow);

        const run = (button, action) => button.connect('clicked', async () => {
            button.set_sensitive(false);
            try {
                showToast(window, await action(keyRow.get_text().trim()));
            } catch (err) {
                showToast(window, err.message);
            } finally {
                button.set_sensitive(true);
            }
        });
        const testBtn = new Gtk.Button({ label: 'Test Key', valign: Gtk.Align.CENTER });
        run(testBtn, async key => {
            if (!key)
                return 'Enter a key first.';
            await provider.testKey(key, { model: settings.get_string(`${provider.id}-model`) });
            return key === await secretService.getApiKey(provider.id)
                ? `Your ${provider.name} key works.`
                : 'This key works. Click Save Key to use it.';
        });
        const saveBtn = new Gtk.Button({
            label: 'Save Key',
            valign: Gtk.Align.CENTER,
            css_classes: ['suggested-action'],
        });
        run(saveBtn, async key => {
            if (key) {
                await secretService.saveApiKey(provider.id, key);
                return `${provider.name} key saved.`;
            }
            await secretService.clearApiKey(provider.id);
            return `${provider.name} key removed.`;
        });
        const actionsRow = new Adw.ActionRow({
            title: 'Key',
            subtitle: 'Saved encrypted in your GNOME Keyring',
        });
        actionsRow.add_suffix(testBtn);
        actionsRow.add_suffix(saveBtn);
        group.add(actionsRow);

        group.add(modelRow);
        return group;
    }
}
