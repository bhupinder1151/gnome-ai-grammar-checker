import { ExtensionPreferences, gettext as _ } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk?version=4.0';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import { SecretService } from './lib/secretService.js';
import { AIProviderFactory } from './lib/providers/providerFactory.js';
import { GEMINI_MODELS } from './lib/providers/geminiProvider.js';
import { AUTOMATIC } from './lib/providers/openRouterProvider.js';
import { HistoryService } from './lib/historyService.js';

export default class GrammarAssistantPreferences extends ExtensionPreferences {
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

        // ==========================================
        // Group 1: AI service
        // ==========================================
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
            description: 'Get a key at aistudio.google.com. With a free key, Google may use your text to improve its products.',
            modelRow: this._createChoiceRow(settings, 'gemini-model', {
                title: 'Model',
                subtitle: 'Flash Lite is cheapest',
                choices: GEMINI_MODELS.map(id => [id, id]),
            }),
        }));
        page.add(this._createProviderGroup(window, settings, secretService, openRouter, {
            description: 'Get a key at openrouter.ai/keys. Most free models may store, train on or publish your text, so do not use them for private text.',
            modelRow: this._createOpenRouterModelRow(window, settings, openRouter),
        }));

        // ==========================================
        // Group 2: Corrections
        // ==========================================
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

        // ==========================================
        // Group 3: Configurable Keyboard Shortcut
        // ==========================================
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
            window.add_toast(new Adw.Toast({ title: 'Shortcut reset to <Super><Alt>g' }));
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

        // ==========================================
        // Group 4: Local History & Privacy
        // ==========================================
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

        const historyRow = new Adw.ActionRow({
            title: 'Clear Local History',
            subtitle: 'Permanently remove all locally cached grammar corrections',
        });

        const clearHistoryBtn = new Gtk.Button({
            label: 'Clear All History',
            css_classes: ['destructive-action'],
            valign: Gtk.Align.CENTER,
        });

        clearHistoryBtn.connect('clicked', async () => {
            clearHistoryBtn.set_sensitive(false);
            try {
                await historyService.clear();
                window.add_toast(new Adw.Toast({ title: 'Local history cleared successfully.' }));
            } catch (err) {
                window.add_toast(new Adw.Toast({ title: `Error: ${err.message}` }));
            } finally {
                clearHistoryBtn.set_sensitive(true);
            }
        });

        historyRow.add_suffix(clearHistoryBtn);
        historyGroup.add(historyRow);

        page.add(historyGroup);

        // ==========================================
        // Group 5: About & Credits
        // ==========================================
        const aboutGroup = new Adw.PreferencesGroup({
            title: 'About',
            description: 'AI-powered grammar and clarity enhancement for Ubuntu desktop.',
        });

        const appRow = new Adw.ActionRow({
            title: 'GNEX Grammar Assistant Extension',
            subtitle: 'Version 1.0.0 (GNOME 45/46)',
        });
        appRow.set_subtitle('Version 1.0.0 (GNOME 45/46)');
        aboutGroup.add(appRow);

        const creditsRow = new Adw.ActionRow({
            title: 'Made using AI and me',
            subtitle: 'Bhupinder Singh',
        });
        creditsRow.set_subtitle('Bhupinder Singh');
        aboutGroup.add(creditsRow);

        page.add(aboutGroup);
    }

    /** A drop-down for a string setting. `choices` holds [value, label] pairs. */
    _createChoiceRow(settings, key, { title, subtitle = '', choices }) {
        const row = new Adw.ComboRow({ title, subtitle });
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
                window.add_toast(new Adw.Toast({ title: `${models.length} free models available` }));
            } catch (err) {
                window.add_toast(new Adw.Toast({ title: err.message }));
            } finally {
                loadBtn.set_sensitive(true);
            }
        });
        row.add_suffix(loadBtn);
        return row;
    }

    /** API key and model of one AI service. */
    _createProviderGroup(window, settings, secretService, provider, { description, modelRow }) {
        const toast = title => window.add_toast(new Adw.Toast({ title, use_markup: false }));
        const group = new Adw.PreferencesGroup({ title: provider.name, description });

        const keyRow = new Adw.PasswordEntryRow({ title: `${provider.name} API Key` });
        secretService.getApiKey(provider.id).then(key => {
            if (key && !keyRow.get_text())
                keyRow.set_text(key);
        }).catch(err => console.error('[GrammarAssistant] Error reading the API key:', err));
        group.add(keyRow);

        const run = (button, action) => button.connect('clicked', async () => {
            button.set_sensitive(false);
            try {
                toast(await action(keyRow.get_text().trim()));
            } catch (err) {
                toast(err.message);
            } finally {
                button.set_sensitive(true);
            }
        });
        const testBtn = new Gtk.Button({ label: 'Test Key', valign: Gtk.Align.CENTER });
        run(testBtn, async key => {
            if (!key)
                return 'Enter a key first.';
            await provider.testKey(key, { model: settings.get_string(`${provider.id}-model`) });
            return `Your ${provider.name} key works.`;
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
