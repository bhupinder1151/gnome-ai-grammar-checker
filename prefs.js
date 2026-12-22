import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk?version=4.0';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';

import { SecretService } from './lib/secretService.js';
import { AIProviderFactory } from './lib/providers/providerFactory.js';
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
        const { providers } = new AIProviderFactory(settings);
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

        // Only the group of the chosen service shows.
        const groups = new Map(providers.map(provider =>
            [provider.id, this._createProviderGroup(window, settings, secretService, provider)]));
        const showChosen = () => {
            const chosen = settings.get_string('active-provider');
            for (const [id, group] of groups)
                group.visible = id === (groups.has(chosen) ? chosen : providers[0].id);
        };
        settings.connect('changed::active-provider', showChosen);
        showChosen();
        for (const group of groups.values())
            page.add(group);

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

    /** API key and model of one AI service. */
    _createProviderGroup(window, settings, secretService, provider) {
        const group = new Adw.PreferencesGroup({ title: provider.name, description: provider.note });

        // Runs an action and shows the message it returns, or its error.
        const createButton = (label, action, properties = {}) => {
            const button = new Gtk.Button({ label, valign: Gtk.Align.CENTER, ...properties });
            button.connect('clicked', async () => {
                button.set_sensitive(false);
                try {
                    showToast(window, await action());
                } catch (err) {
                    showToast(window, err.message);
                } finally {
                    button.set_sensitive(true);
                }
            });
            return button;
        };

        const keyRow = new Adw.PasswordEntryRow({ title: `${provider.name} API Key` });
        const typedKey = () => keyRow.get_text().trim();
        secretService.getApiKey(provider.id).then(key => {
            if (key && !keyRow.get_text())
                keyRow.set_text(key);
        }).catch(err => console.error('[AIGrammarChecker] Error reading the API key:', err));

        if (provider.canSignIn) {
            const signInRow = new Adw.ActionRow({
                title: `Sign in with ${provider.name}`,
                subtitle: 'Gets your own key in the browser. A free account is enough.',
            });
            let cancellable = null;
            const signInBtn = new Gtk.Button({ label: 'Sign in', valign: Gtk.Align.CENTER, css_classes: ['suggested-action'] });
            signInBtn.connect('clicked', async () => {
                // Clicking again starts over, for example after closing the page in the browser.
                cancellable?.cancel();
                const current = cancellable = new Gio.Cancellable();
                try {
                    const key = await provider.signIn(url => new Gtk.UriLauncher({ uri: url }).launch(window, null, null), current);
                    await secretService.saveApiKey(provider.id, key);
                    keyRow.set_text(key);
                    showToast(window, `You are signed in to ${provider.name}.`);
                } catch (err) {
                    if (!current.is_cancelled())
                        showToast(window, err.message);
                }
            });
            window.connect('close-request', () => {
                cancellable?.cancel();
                return false;
            });
            signInRow.add_suffix(signInBtn);
            group.add(signInRow);
        }
        const isCustom = provider.keyUrl === '';
        if (isCustom) {
            for (const [key, title] of [['custom-url', 'Address, such as http://localhost:11434/v1'], ['custom-model', 'Model']]) {
                const row = new Adw.EntryRow({ title });
                settings.bind(key, row, 'text', Gio.SettingsBindFlags.DEFAULT);
                group.add(row);
            }
        }
        group.add(keyRow);

        const actionsRow = new Adw.ActionRow({
            title: 'Key',
            subtitle: isCustom ? 'Leave it empty if the service needs none' : 'Saved encrypted in your GNOME Keyring',
        });
        if (!isCustom) {
            const link = new Gtk.LinkButton({ uri: provider.keyUrl, label: 'Get Key', valign: Gtk.Align.CENTER });
            actionsRow.add_suffix(link);
        }
        actionsRow.add_suffix(createButton('Test Key', async () => {
            const key = typedKey();
            if (!key && !isCustom)
                return 'Enter a key first.';
            await provider.testKey(key, { model: settings.get_string(`${provider.id}-model`) });
            if (isCustom && !key)
                return 'The service works.';
            return key === await secretService.getApiKey(provider.id)
                ? `Your ${provider.name} key works.`
                : 'This key works. Click Save Key to use it.';
        }));
        actionsRow.add_suffix(createButton('Save Key', async () => {
            const key = typedKey();
            if (key) {
                await secretService.saveApiKey(provider.id, key);
                return `${provider.name} key saved.`;
            }
            await secretService.clearApiKey(provider.id);
            return `${provider.name} key removed.`;
        }, provider.canSignIn ? {} : { css_classes: ['suggested-action'] }));
        group.add(actionsRow);

        if (!isCustom)
            group.add(this._createModelRow(settings, provider, typedKey, createButton));
        return group;
    }

    /** The full list changes often, so it is loaded when asked for. */
    _createModelRow(settings, provider, typedKey, createButton) {
        const row = this._createChoiceRow(settings, `${provider.id}-model`, {
            title: 'Model',
            subtitle: provider.canSignIn ? 'Single models are often busy' : '',
            choices: provider.models,
        });
        row.add_suffix(createButton('Load List', async () => {
            const key = typedKey();
            if (!key && !provider.canSignIn)
                return 'Enter a key first.';
            const known = provider.models.map(([id]) => id);
            const models = await provider.fetchModels(key);
            row.setChoices([...provider.models, ...models.filter(id => !known.includes(id)).map(id => [id, id])]);
            const kind = provider.canSignIn ? 'free model' : 'model';
            return `${models.length} ${kind}${models.length === 1 ? '' : 's'} available`;
        }));
        return row;
    }
}
