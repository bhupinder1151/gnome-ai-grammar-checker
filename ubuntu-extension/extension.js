import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import { GrammarService } from './lib/grammarService.js';
import { AssistantView } from './ui/assistantView.js';
import { HistoryView } from './ui/historyView.js';

export default class GrammarAssistantExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._grammarService = new GrammarService(this._settings);

        // 1. Create Top Panel Indicator with custom icon
        this._indicator = new PanelMenu.Button(0.0, this.metadata.name, false);
        this._indicator.add_style_class_name('grammar-indicator-button');

        const iconPath = GLib.build_filenamev([this.path, 'icons', 'grammar-assistant.png']);
        const iconFile = Gio.File.new_for_path(iconPath);
        const gicon = new Gio.FileIcon({ file: iconFile });

        const icon = new St.Icon({
            gicon: gicon,
            style_class: 'system-status-icon',
            icon_size: 20,
        });
        this._indicator.add_child(icon);

        // 2. Build the in-popup UI
        this._buildMenu();

        // 3. Add to Main.panel status area
        Main.panel.addToStatusArea(this.uuid, this._indicator);

        // 4. Register Keyboard Shortcut & Listen for Dynamic Changes
        this._bindShortcut();
        this._shortcutChangedId = this._settings.connect('changed::shortcut-toggle', () => {
            this._rebindShortcut();
        });

        // Auto-focus input when menu opens
        this._indicator.menu.connect('open-state-changed', (menu, isOpen) => {
            if (isOpen && this._currentTab === 'assistant') {
                this._assistantView.focusInput();
            }
        });
    }

    _bindShortcut() {
        try {
            Main.wm.addKeybinding(
                'shortcut-toggle',
                this._settings,
                Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
                // POPUP: the shortcut also closes the popup.
                Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
                () => this._toggleMenu()
            );
        } catch (e) {
            console.error('[GrammarAssistant] Failed to bind shortcut:', e);
        }
    }

    _unbindShortcut() {
        try {
            Main.wm.removeKeybinding('shortcut-toggle');
        } catch (e) {
            // ignore if not registered
        }
    }

    _rebindShortcut() {
        this._unbindShortcut();
        this._bindShortcut();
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

        this._historyView = new HistoryView(this._grammarService.historyService, entry => {
            this._assistantView.showEntry(entry);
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

    _toggleMenu() {
        if (this._indicator) {
            this._indicator.menu.toggle();
            if (this._indicator.menu.isOpen && this._currentTab === 'assistant') {
                this._assistantView.focusInput();
            }
        }
    }

    disable() {
        if (this._shortcutChangedId) {
            this._settings.disconnect(this._shortcutChangedId);
            this._shortcutChangedId = null;
        }

        this._unbindShortcut();

        if (this._assistantView) {
            // GNOME disables extensions while the screen is locked. Kept in memory
            // only, so that unfinished text is still there after unlocking.
            this._sheetState = this._assistantView.state;
            this._assistantView.destroy();
            this._assistantView = null;
        }

        if (this._historyView) {
            this._historyView.destroy();
            this._historyView = null;
        }

        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }

        this._tabButtons = null;
        this._grammarService = null;
        this._settings = null;
    }
}
