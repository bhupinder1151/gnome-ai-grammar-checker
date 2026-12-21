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
                Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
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
        const menuSection = new PopupMenu.PopupMenuSection();
        const mainContainer = new St.BoxLayout({
            vertical: true,
            style_class: 'grammar-popup-container',
            x_expand: true,
        });

        // --- Header with View Switcher ---
        const headerBox = new St.BoxLayout({
            style_class: 'grammar-header-box',
            x_expand: true,
        });

        this._assistantTabBtn = new St.Button({
            label: 'Assistant',
            style_class: 'grammar-tab-btn grammar-tab-btn-active',
            can_focus: true,
        });
        this._assistantTabBtn.connect('clicked', () => this._switchTab('assistant'));
        headerBox.add_child(this._assistantTabBtn);

        this._historyTabBtn = new St.Button({
            label: 'History',
            style_class: 'grammar-tab-btn',
            can_focus: true,
        });
        this._historyTabBtn.connect('clicked', () => this._switchTab('history'));
        headerBox.add_child(this._historyTabBtn);

        // Settings gear button
        const settingsBtn = new St.Button({
            child: new St.Icon({
                icon_name: 'emblem-system-symbolic',
                icon_size: 14,
            }),
            style_class: 'grammar-header-action-btn grammar-icon-btn',
            can_focus: true,
            x_expand: true,
            x_align: Clutter.ActorAlign.END,
        });
        settingsBtn.connect('clicked', () => {
            this._indicator.menu.close();
            this.openPreferences();
        });
        headerBox.add_child(settingsBtn);

        mainContainer.add_child(headerBox);

        // --- View Stack ---
        this._viewsContainer = new St.BoxLayout({
            vertical: true,
            x_expand: true,
            y_expand: true,
        });

        // Assistant View
        this._assistantView = new AssistantView(this._grammarService, () => {
            if (this._historyView) {
                this._historyView.refresh();
            }
        });
        this._viewsContainer.add_child(this._assistantView.actor);

        // History View
        this._historyView = new HistoryView(this._grammarService.historyService);
        this._historyView.actor.visible = false;
        this._viewsContainer.add_child(this._historyView.actor);

        mainContainer.add_child(this._viewsContainer);

        const menuItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
        });
        menuItem.add_child(mainContainer);
        menuSection.addMenuItem(menuItem);

        this._indicator.menu.addMenuItem(menuSection);
        this._currentTab = 'assistant';
    }

    _switchTab(tab) {
        this._currentTab = tab;
        if (tab === 'assistant') {
            this._assistantTabBtn.set_style_class_name('grammar-tab-btn grammar-tab-btn-active');
            this._historyTabBtn.set_style_class_name('grammar-tab-btn');
            this._assistantView.actor.visible = true;
            this._historyView.actor.visible = false;
            this._assistantView.focusInput();
        } else {
            this._assistantTabBtn.set_style_class_name('grammar-tab-btn');
            this._historyTabBtn.set_style_class_name('grammar-tab-btn grammar-tab-btn-active');
            this._assistantView.actor.visible = false;
            this._historyView.actor.visible = true;
            this._historyView.refresh();
        }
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
            this._assistantView.destroy();
            this._assistantView = null;
        }

        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }

        this._historyView = null;
        this._grammarService = null;
        this._settings = null;
    }
}
