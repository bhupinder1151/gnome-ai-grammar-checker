# GNOME Shell (Ubuntu) Extensions: The Fundamentals

This guide explains how Ubuntu/GNOME Shell extensions work, how they are structured, and how the code we are building operates under the hood.

---

## 1. What is a GNOME Shell Extension?

Ubuntu (version 17.10 and newer, including **Ubuntu 24.04 LTS**) uses **GNOME Shell** as its desktop environment and window manager.

A GNOME Shell extension is **not** a standalone background application or daemon. Instead, it is an **in-process plugin** that runs directly inside the GNOME Shell compositor process (`gnome-shell`).
- Because it runs inside GNOME Shell, it has direct access to the desktop UI, the top panel, system notifications, keyboard shortcuts, and the graphics pipeline.
- It is written in **JavaScript** executed by **GJS** (GNOME JavaScript).

---

## 2. The Runtime: GJS & GObject Introspection

### What is GJS?
GJS combines Mozilla’s **SpiderMonkey JavaScript engine** with **GObject Introspection (GI)**.
- GI allows JavaScript code to call native C/C++ libraries (like GTK, GLib, Gio, Libsoup, Libsecret, Clutter) seamlessly.
- You import native libraries using the `gi://` scheme:

```javascript
import St from 'gi://St';           // Shell Toolkit (UI widgets)
import Clutter from 'gi://Clutter'; // Layout & animation engine
import Gio from 'gi://Gio';         // I/O, file systems, settings
import GLib from 'gi://GLib';       // Utility functions & event loop
import Soup from 'gi://Soup?version=3.0'; // HTTP networking
import Secret from 'gi://Secret';   // Secure password/key storage
```

### Modern GNOME 45+ Architecture (Ubuntu 24.04 uses GNOME 46)
Starting with GNOME 45, extensions use standard **ECMAScript Modules (ESM)**:
- Standard `import` and `export` statements are used (the legacy `imports.gi...` syntax is deprecated).
- Extensions are object-oriented and subclass `Extension` from `resource:///org/gnome/shell/extensions/extension.js`.

---

## 3. Anatomy of a GNOME Shell Extension

A complete, professional extension consists of these key files:

```text
ubuntu-extension/
├── metadata.json           # Extension descriptor & metadata
├── extension.js            # Main runtime entry point (in-shell code)
├── prefs.js                # Preferences UI (Settings dialog)
├── stylesheet.css          # Custom styling for UI elements
└── schemas/                # GSettings configuration schema
    └── org.gnome.shell.extensions.bhupinder1151.grammar-assistant.gschema.xml
```

### 1. `metadata.json`
Tells GNOME Shell how to identify and load your extension:
- `uuid`: A unique identifier formatted like an email (e.g. `gnex-grammar-assistant@yourdomain.org`).
- `name`: Display name shown in Ubuntu Extension Manager.
- `description`: Summary of what the extension does.
- `shell-version`: Array of supported GNOME versions (e.g. `["46"]` for Ubuntu 24.04).
- `settings-schema`: ID of the GSettings schema if settings are used.

### 2. `extension.js`
The main lifecycle module. It exports a default class extending `Extension`:

```javascript
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export default class GrammarAssistantExtension extends Extension {
    enable() {
        // Called when extension is turned ON.
        // 1. Create panel button & popup menu.
        // 2. Add button to Main.panel.addToStatusArea(this.uuid, indicator).
        // 3. Register global keyboard shortcuts if configured.
    }

    disable() {
        // Called when extension is turned OFF, locked, or uninstalled.
        // MUST clean up all UI widgets, disconnect event listeners,
        // cancel pending network requests, and nullify references.
    }
}
```

### 3. `prefs.js`
Renders the Settings window using **GTK 4** and **Libadwaita** (`Adw`):
- Users open this via Ubuntu Extensions app or the gear button in the popup.
- Used to configure AI model preferences, prompt behavior, and enter API credentials.

```javascript
import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import Adw from 'gi://Adw';

export default class GrammarAssistantPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const page = new Adw.PreferencesPage();
        const group = new Adw.PreferencesGroup({ title: 'AI Configuration' });
        // Add settings rows (e.g., API key entry, model selection)
        page.add(group);
        window.add(page);
    }
}
```

---

## 4. Shell UI Toolkit: `St` & `Clutter`

GNOME Shell uses its own widget toolkit called **St (Shell Toolkit)** built on top of **Clutter**:
- `St.BoxLayout`: A container that stacks children horizontally or vertically.
- `St.Entry`: A text input field (single-line or multiline container).
- `St.Button`: Clickable buttons (can contain text or icons).
- `St.Label`: Text display label with support for text wrapping.
- `St.ScrollView`: A scrollable container for chat history and long text.
- `St.Icon`: Displays symbolic system icons (e.g. `edit-find-symbolic`, `edit-copy-symbolic`).
- `PanelMenu.Button`: The top bar button that reveals a popup container when clicked.

---

## 5. The Golden Rule: Non-Blocking Asynchronous Code

> ⚠️ **CRITICAL ARCHITECTURE REQUIREMENT**
> 
> Because GNOME Shell runs on a **single main thread (the UI thread)**, any blocking synchronous operation will **freeze the entire desktop** (mouse pointer lags, animations pause, windows stop redrawing).

- **Never** use synchronous network calls.
- **Always** use asynchronous APIs:
  - `Soup.Session.send_and_read_async(...)` for HTTP requests to Gemini.
  - `Secret.password_lookup(...)` and `Secret.password_store(...)` for keyring operations.
  - `Gio.File.load_contents_async(...)` and `replace_contents_async(...)` for local history files.

---

## 6. How to Test and Debug

### Location of Installed Extensions
User-installed extensions are placed in:
```bash
~/.local/share/gnome-shell/extensions/<uuid>/
```

### Viewing Logs
GNOME Shell routes all `console.log()` and error messages to `journalctl`:
```bash
journalctl -f -o cat /usr/bin/gnome-shell
```

### Reloading Extensions
- Run `./reload.sh`. Style changes show at once.
- GNOME Shell keeps JavaScript in memory, so turning the extension off and on does not load changed code. Restart GNOME Shell for that: press `Alt+F2` and enter `r` on X11, or log out and in on Wayland.
- **Docker (safest)**: `./tests/app.sh` opens the extension in its own small desktop, and `./tests/run.sh` runs all tests.
- **Nested GNOME Shell**:
  You can run a nested GNOME Shell window inside your existing desktop to test without affecting your main session:
  ```bash
  dbus-run-session -- gnome-shell --nested --wayland
  ```
