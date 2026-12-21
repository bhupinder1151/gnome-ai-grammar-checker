import { ExtensionPreferences, gettext as _ } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk?version=4.0';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import { SecretService } from './lib/secretService.js';
import { GeminiProvider } from './lib/providers/geminiProvider.js';
import { HistoryService } from './lib/historyService.js';

export default class GrammarAssistantPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const secretService = new SecretService();
        const geminiProvider = new GeminiProvider();
        const historyService = new HistoryService();

        window.set_default_size(620, 740);

        // --- Page: General Settings ---
        const page = new Adw.PreferencesPage({
            title: 'General',
            icon_name: 'accessories-text-editor-symbolic',
        });
        window.add(page);

        // ==========================================
        // Group 1: API Credentials (Encrypted Keyring)
        // ==========================================
        const credentialsGroup = new Adw.PreferencesGroup({
            title: 'AI Credentials & Security',
            description: 'API keys are stored encrypted in GNOME Keyring and never saved in plaintext.',
        });

        const apiKeyRow = new Adw.PasswordEntryRow({
            title: 'Google Gemini API Key',
        });

        // Load existing key asynchronously from Keyring
        secretService.getApiKey('gemini').then(existingKey => {
            if (existingKey) {
                apiKeyRow.set_text(existingKey);
            }
        }).catch(err => {
            console.error('[GrammarAssistant] Error retrieving API key from keyring:', err);
        });

        credentialsGroup.add(apiKeyRow);

        // Action Buttons Row (Save & Test)
        const credentialActionsRow = new Adw.ActionRow({
            title: 'Credential Actions',
            subtitle: 'Save to Keyring or test connection to Google AI Studio',
        });

        const buttonBox = new Gtk.Box({
            orientation: Gtk.Orientation.HORIZONTAL,
            spacing: 8,
            valign: Gtk.Align.CENTER,
        });

        const testBtn = new Gtk.Button({
            label: 'Test Connection',
        });

        const saveBtn = new Gtk.Button({
            label: 'Save Key',
            css_classes: ['suggested-action'],
        });

        saveBtn.connect('clicked', async () => {
            const enteredKey = apiKeyRow.get_text().trim();
            saveBtn.set_sensitive(false);
            try {
                if (enteredKey) {
                    await secretService.saveApiKey('gemini', enteredKey);
                    window.add_toast(new Adw.Toast({ title: 'API key saved securely to GNOME Keyring!' }));
                } else {
                    await secretService.clearApiKey('gemini');
                    window.add_toast(new Adw.Toast({ title: 'API key cleared from Keyring.' }));
                }
            } catch (err) {
                window.add_toast(new Adw.Toast({ title: `Error: ${err.message}` }));
            } finally {
                saveBtn.set_sensitive(true);
            }
        });

        testBtn.connect('clicked', async () => {
            const enteredKey = apiKeyRow.get_text().trim();
            if (!enteredKey) {
                window.add_toast(new Adw.Toast({ title: 'Please enter an API key to test.' }));
                return;
            }

            testBtn.set_sensitive(false);
            testBtn.set_label('Testing...');
            const model = settings.get_string('gemini-model');

            try {
                const res = await geminiProvider.testConnection(enteredKey, { model });
                window.add_toast(new Adw.Toast({ title: res.message }));
            } catch (err) {
                window.add_toast(new Adw.Toast({ title: `Connection failed: ${err.message}` }));
            } finally {
                testBtn.set_sensitive(true);
                testBtn.set_label('Test Connection');
            }
        });

        buttonBox.append(testBtn);
        buttonBox.append(saveBtn);
        credentialActionsRow.add_suffix(buttonBox);
        credentialsGroup.add(credentialActionsRow);

        page.add(credentialsGroup);

        // ==========================================
        // Group 2: Model Configuration & API Version
        // ==========================================
        const modelGroup = new Adw.PreferencesGroup({
            title: 'AI Model & API Version',
            description: 'Select the Google Gemini model variant and review active API version details.',
        });

        // Gemini models ordered by lowest credit cost first
        const defaultModels = [
            'gemini-3.5-flash-lite',
            'gemini-3.8-flash',
            'gemini-3.7-flash',
            'gemini-3.6-flash',
            'gemini-flash-latest',
            'gemini-pro-latest',
        ];

        let currentModel = settings.get_string('gemini-model');
        if (!defaultModels.includes(currentModel) || currentModel.startsWith('gemini-1.') || currentModel.startsWith('gemini-2.')) {
            currentModel = 'gemini-3.5-flash-lite';
            settings.set_string('gemini-model', currentModel);
        }

        const modelStrings = Gtk.StringList.new(defaultModels);

        const modelRow = new Adw.ComboRow({
            title: 'Gemini Model',
            subtitle: 'gemini-3.5-flash-lite uses the lowest credits / cost and is recommended for everyday proofreading',
            model: modelStrings,
        });

        const selectedIndex = defaultModels.indexOf(currentModel);
        if (selectedIndex >= 0) {
            modelRow.set_selected(selectedIndex);
        }

        modelRow.connect('notify::selected', () => {
            const idx = modelRow.get_selected();
            if (idx >= 0 && idx < defaultModels.length) {
                settings.set_string('gemini-model', defaultModels[idx]);
            }
        });

        modelGroup.add(modelRow);

        // API Protocol / Version Info Row
        const apiVersionRow = new Adw.ActionRow({
            title: 'Gemini API Protocol Version',
            subtitle: 'v1beta (Google AI Studio REST endpoint: /v1beta/models/{model}:generateContent)',
        });
        apiVersionRow.set_subtitle('v1beta (Google AI Studio REST endpoint: /v1beta/models/{model}:generateContent)');
        modelGroup.add(apiVersionRow);

        page.add(modelGroup);

        // ==========================================
        // Group 3: Configurable Keyboard Shortcut
        // ==========================================
        const shortcutGroup = new Adw.PreferencesGroup({
            title: 'Keyboard Shortcut',
            description: 'Set a custom global shortcut to open the popup. Examples: <Super><Alt>g, <Super>g, <Control><Alt>g',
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
            const text = shortcutEntryRow.get_text().trim();
            if (!text) return;

            const [valid, key, mods] = Gtk.accelerator_parse(text);
            if (valid && key !== 0) {
                const canonicalName = Gtk.accelerator_name(key, mods);
                settings.set_strv('shortcut-toggle', [canonicalName]);
            }
        });

        shortcutGroup.add(shortcutEntryRow);
        page.add(shortcutGroup);

        // ==========================================
        // Group 4: Local History & Privacy
        // ==========================================
        const historyGroup = new Adw.PreferencesGroup({
            title: 'Local History & Privacy',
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
}
