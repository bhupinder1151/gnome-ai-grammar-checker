import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import { GrammarService } from './lib/grammarService.js';
import { AssistantView } from './ui/assistantView.js';
import { HistoryView } from './ui/historyView.js';
import { SetupView } from './ui/setupView.js';
import { createVerticalBox } from './ui/verticalBox.js';

export default class GrammarCheckerExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._grammarService = new GrammarService(this._settings);

        this._indicator = new PanelMenu.Button(0.0, this.metadata.name, false);
        this._indicator.add_style_class_name('grammar-indicator-button');
        this._indicator.add_child(new St.Icon({
            gicon: Gio.icon_new_for_string(`${this.path}/icons/ai-grammar-checker-symbolic.svg`),
            style_class: 'system-status-icon',
        }));
        this._buildMenu();
        Main.panel.addToStatusArea(this.uuid, this._indicator);

        // GNOME follows changes of the setting itself.
        Main.wm.addKeybinding(
            'shortcut-toggle',
            this._settings,
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            // POPUP: the shortcut also closes the popup.
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
            () => this._indicator.menu.toggle()
        );

        this._indicator.menu.connect('open-state-changed', (_menu, isOpen) => {
            if (!isOpen)
                return;
            if (this._currentTab === 'assistant')
                this._showSheetOrSetup();
            else
                this._historyView.refresh(); // Settings may have cleared it
        });
    }

    _buildMenu() {
        const box = this._indicator.menu.box;
        box.add_style_class_name('gnex-popup');

        const menuSection = new PopupMenu.PopupMenuSection();
        const mainContainer = createVerticalBox({
            style_class: 'gnex-container',
            x_expand: true,
        });

        // --- Header: tabs and settings ---
        const header = new St.BoxLayout({ style_class: 'gnex-header', x_expand: true });

        this._tabButtons = {};
        for (const [tab, label] of [['assistant', 'Write'], ['history', 'History']]) {
            const btn = new St.Button({ label, style_class: 'button flat gnex-tab', can_focus: true });
            btn.connect('clicked', () => this._switchTab(tab));
            header.add_child(btn);
            this._tabButtons[tab] = btn;
        }

        const settingsBtn = new St.Button({
            child: new St.Icon({ icon_name: 'emblem-system-symbolic', icon_size: 16 }),
            style_class: 'button flat gnex-icon-btn',
            accessible_name: 'Settings',
            can_focus: true,
            x_expand: true,
            x_align: Clutter.ActorAlign.END,
        });
        settingsBtn.connect('clicked', () => this._openSettings());
        header.add_child(settingsBtn);
        mainContainer.add_child(header);

        // --- Views ---
        this._assistantView = new AssistantView(this._grammarService, () => {
            // The list is built when the tab is opened.
            if (this._currentTab === 'history')
                this._historyView.refresh();
        });
        if (this._sheetState)
            this._assistantView.restore(this._sheetState);
        mainContainer.add_child(this._assistantView.actor);

        this._setupView = new SetupView(this._grammarService, {
            onSaved: () => this._showSheetOrSetup(),
            onOpenUrl: url => {
                this._indicator.menu.close();
                Gio.AppInfo.launch_default_for_uri(url, global.create_app_launch_context(0, -1));
            },
            onOpenSettings: () => this._openSettings(),
        });
        mainContainer.add_child(this._setupView.actor);

        this._historyView = new HistoryView(this._grammarService.historyService, (entry, entries) => {
            this._assistantView.showEntry(entry, entries);
            this._switchTab('assistant');
        }, () => this._tabButtons.history.grab_key_focus());
        mainContainer.add_child(this._historyView.actor);

        const menuItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'gnex-menu-item',
        });
        menuItem.setOrnament(PopupMenu.Ornament.HIDDEN);
        menuItem.add_child(mainContainer);
        menuSection.addMenuItem(menuItem);

        // Follow the theme, also when it changes while the popup is open.
        box.connect('style-changed', () => {
            const { red, green, blue } = box.get_theme_node().get_foreground_color();
            const isDark = red + green + blue > 382; // light text
            if (isDark)
                mainContainer.add_style_class_name('gnex-dark');
            else
                mainContainer.remove_style_class_name('gnex-dark');
            this._assistantView.setDark(isDark);
        });

        this._indicator.menu.addMenuItem(menuSection);
        this._setupNeeded = false;
        this._switchTab('assistant');
    }

    _switchTab(tab) {
        this._currentTab = tab;
        for (const [name, btn] of Object.entries(this._tabButtons)) {
            if (name === tab)
                btn.add_style_class_name('gnex-tab-active');
            else
                btn.remove_style_class_name('gnex-tab-active');
        }

        this._historyView.actor.visible = tab === 'history';
        if (tab === 'history')
            this._historyView.refresh();
        this._setSetupNeeded(this._setupNeeded);
    }

    _setSetupNeeded(needed) {
        this._setupNeeded = needed;
        const onSheetTab = this._currentTab === 'assistant';
        this._assistantView.actor.visible = onSheetTab && !needed;
        this._setupView.actor.visible = onSheetTab && needed;
        if (onSheetTab && this._indicator.menu.isOpen)
            (needed ? this._setupView : this._assistantView).focusInput();
    }

    /** Shows the setup if the chosen service has no key. */
    async _showSheetOrSetup() {
        this._setSetupNeeded(this._setupNeeded);
        const setupView = this._setupView;
        let needed = false;
        try {
            needed = !await this._grammarService.isReady();
        } catch (error) {
            // The sheet explains it when the user asks for a correction.
            console.error('[AIGrammarChecker] Error reading the API key:', error);
        }
        if (this._setupView !== setupView)
            return; // disabled in the meantime
        setupView.refresh();
        if (needed !== this._setupNeeded)
            this._setSetupNeeded(needed);
    }

    _openSettings() {
        this._indicator.menu.close();
        this.openPreferences();
    }

    disable() {
        Main.wm.removeKeybinding('shortcut-toggle');

        // GNOME disables extensions while the screen is locked. Kept in memory
        // only, so that unfinished text is still there after unlocking.
        this._sheetState = this._assistantView.state;
        this._assistantView.destroy();
        this._assistantView = null;
        this._historyView.destroy();
        this._historyView = null;
        this._setupView.destroy();
        this._setupView = null;
        this._indicator.destroy();
        this._indicator = null;

        this._tabButtons = null;
        this._grammarService = null;
        this._settings = null;
    }
}
