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

export default class GrammarAssistantExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._grammarService = new GrammarService(this._settings);

        this._indicator = new PanelMenu.Button(0.0, this.metadata.name, false);
        this._indicator.add_style_class_name('grammar-indicator-button');
        this._indicator.add_child(new St.Icon({
            gicon: Gio.icon_new_for_string(`${this.path}/icons/grammar-assistant.png`),
            style_class: 'system-status-icon',
            icon_size: 20,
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
                this._assistantView.focusInput();
            else
                this._historyView.refresh(); // Settings may have cleared it
        });
    }

    _buildMenu() {
        // Colours the whole popup, not only the content inside it.
        this._indicator.menu.box.add_style_class_name('gnex-popup');

        const menuSection = new PopupMenu.PopupMenuSection();
        const mainContainer = new St.BoxLayout({
            vertical: true,
            style_class: 'gnex-container',
            x_expand: true,
        });

        // --- Header: tabs and settings ---
        const header = new St.BoxLayout({ style_class: 'gnex-header', x_expand: true });

        this._tabButtons = {};
        for (const [tab, label] of [['assistant', 'Write'], ['history', 'History']]) {
            const btn = new St.Button({ label, style_class: 'gnex-tab', can_focus: true });
            btn.connect('clicked', () => this._switchTab(tab));
            header.add_child(btn);
            this._tabButtons[tab] = btn;
        }

        const settingsBtn = new St.Button({
            child: new St.Icon({ icon_name: 'emblem-system-symbolic', icon_size: 16 }),
            style_class: 'gnex-icon-btn',
            accessible_name: 'Settings',
            can_focus: true,
            x_expand: true,
            x_align: Clutter.ActorAlign.END,
        });
        settingsBtn.connect('clicked', () => {
            this._indicator.menu.close();
            this.openPreferences();
        });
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

        this._indicator.menu.addMenuItem(menuSection);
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

        this._assistantView.actor.visible = tab === 'assistant';
        this._historyView.actor.visible = tab === 'history';
        if (tab === 'history')
            this._historyView.refresh();
        else if (this._indicator.menu.isOpen)
            this._assistantView.focusInput();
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
        this._indicator.destroy();
        this._indicator = null;

        this._tabButtons = null;
        this._grammarService = null;
        this._settings = null;
    }
}
