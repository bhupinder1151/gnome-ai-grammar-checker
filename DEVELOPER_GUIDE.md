# AI Grammar Checker — Developer & Customization Guide

Welcome to the complete developer and maintenance handbook for **AI Grammar Checker** (`ai-grammar-checker@bhupinder1151.github.io`).

This guide explains:
1. **[Where and What to Edit](#where-and-what-to-edit)** — Complete map of every component (icons, text box, buttons, cards, diffs, settings, AI prompts).
2. **[How to Test Edits](#how-to-test-edits)** — Docker tests, reloading and live debugging.
3. **[Preparing for the Final Product](#preparing-for-the-final-product)** — Versioning, packaging, and submitting to the GNOME Extensions Store (EGO).

---

## Codebase Architecture Map

Here is the directory structure and the responsibility of each file:

```text
./
├── metadata.json           # Extension UUID, supported GNOME versions, metadata
├── extension.js            # Top-panel indicator, popup window, shortcut binder, lifecycle
├── prefs.js                # Preferences window (GTK4 / Libadwaita)
├── stylesheet.css          # Visual styling for the popup, cards, buttons, and diffs
├── reload.sh               # Installs the current code and shows recent messages
├── pack.sh                 # Distribution packager for extensions.gnome.org
├── install.sh              # Full local installation and compilation script
├── icons/                  # The top-panel icon
├── design/                 # Artwork that is not part of the package
├── lib/
│   ├── grammarService.js   # Asks the chosen service and saves the result
│   ├── prompt.js           # Instructions for the AI, and how its reply is read
│   ├── http.js             # Sends requests
│   ├── markup.js           # Compares texts and draws proofreader's marks
│   ├── historyService.js   # Offline local history storage (~/.local/share/grammar-assistant/)
│   ├── secretService.js    # GNOME Keyring encrypted credential vault (libsecret)
│   ├── browserSignIn.js    # Signs in to a service with the browser
│   └── providers/
│       ├── baseProvider.js       # What every AI service has to offer
│       ├── chatProvider.js       # OpenAI's format; also OpenAI, Groq and Mistral
│       ├── openRouterProvider.js # OpenRouter, with a chain of free models
│       ├── geminiProvider.js     # Google Gemini
│       ├── claudeProvider.js     # Claude
│       ├── customProvider.js     # Any other service with OpenAI's format
│       └── providerFactory.js    # List of services
├── schemas/
│   └── org.gnome.shell.extensions.bhupinder1151.grammar-assistant.gschema.xml
└── ui/
    ├── setupView.js        # First-time setup, shown until there is a key
    ├── assistantView.js    # The sheet: writing and marked-up result
    ├── verticalBox.js      # A layout that works on every GNOME version
    └── historyView.js      # Browse past queries, copy old results, delete items
```

---

## Where and What to Edit

### 1. Top Panel Icon & Indicator

#### A. Replacing the Icon Image
- **Directory**: `icons/`
- **Main file**: `icons/ai-grammar-checker-symbolic.svg` (16x16)
- **Design rule**: One colour, filled shapes only. GNOME paints the fills in the colour of the panel, but not strokes. The name must end in `-symbolic.svg`.
- The coloured artwork for the store page is in `design/grammar-assistant.png`.

#### B. Indicator and Popup Size
- **Icon size**: set by GNOME through the `system-status-icon` class, like the other icons in the panel.
- **Popup width**: `.gnex-container` in `stylesheet.css`.

---

### 2. The Sheet (`ui/assistantView.js`)

The popup has one sheet with two states: writing (an `St.Entry`) and result (an `St.Label` in the same place). `_update()` shows the controls for the current state.

| What to change | Where to edit |
| :--- | :--- |
| **Placeholder text** | `hint_text` in `_buildSheet` |
| **Buttons and labels** | `_buildActions` and `_update` |
| **Status line text** | `_showHint` and `_showResult` |
| **Submit hotkey** | `key-press-event` handler in `_buildSheet` |
| **Sheet colour and height limits** | `.gnex-sheet` in `stylesheet.css` |
| **Text size and colour** | `.gnex-entry` and `.gnex-result` in `stylesheet.css` |

The popup follows the desktop theme: dark or light, with its accent colour. Buttons use the theme's classes `button`, `button flat` and `button default` (the accent colour). The few colours of our own are listed at the top of `stylesheet.css`, each with a light and a dark value; rules for dark themes start with `.gnex-dark`. Green is used only for the "done" tick.

> [!IMPORTANT]
> In GNOME Shell 46, `St.ScrollView` requires a child that implements `StScrollable`, set with `set_child()`. That is why the entry and result sit inside an `St.BoxLayout`.

### 3. Proofreader's Marks (`lib/markup.js`)

`diffTexts` compares the typed and corrected text word by word, and `toPangoMarkup` draws the marks. The red of struck words is `REMOVED_COLOR`, because Pango markup cannot use the stylesheet. After changing this file, run:

```bash
gjs -m tests/markup.test.js
```

### 4. History

| What to change | Where to edit |
| :--- | :--- |
| **Rows and day headings** | `_createRow` and `_dayName` in `ui/historyView.js` |
| **History file path** | `lib/historyService.js` |
| **Styling** | `.gnex-history-*` in `stylesheet.css` |

---

### 5. Settings / Preferences Window (Adwaita)

- **File**: `prefs.js`
- **Schema**: `schemas/org.gnome.shell.extensions.bhupinder1151.grammar-assistant.gschema.xml`

| What to change | Where to edit | Details |
| :--- | :--- | :--- |
| **Default models** | `schemas/...gschema.xml` and `models` in `lib/providers/` | Keep both the same; the first in the list is the default |
| **Free models tried by "Automatic"** | `lib/providers/openRouterProvider.js` | `AUTOMATIC_MODELS`, three at most |
| **Keyring schema** | `lib/secretService.js` | One key per provider ID |
| **Key and model rows** | `prefs.js` | `_createProviderGroup`; only the chosen service shows |
| **Shortcut Configuration** | `prefs.js` (`shortcutEntryRow`) | Parses GTK accelerators and saves to GSettings `shortcut-toggle` |
| **About & Credits Group** | `prefs.js` (`aboutGroup`) | Shows the version and **"Made using AI and me" / "Bhupinder Singh"** |

---

### 6. AI Prompt & Services

- **Prompt, writing styles and reply format**: `lib/prompt.js`, shared by all services. After changing it, run `gjs -m tests/prompt.test.js`.
- **Services**: `lib/providers/`. A provider only knows how to send a prompt and test a key.

To add a service:
1. If it uses OpenAI's format, add a small subclass of `ChatProvider` in `lib/providers/chatProvider.js`. Otherwise create a subclass of `BaseAIProvider` with `complete()`, `testKey()` and `fetchModels()`.
2. Add it to the list in `lib/providers/providerFactory.js`.
3. Add a `<id>-model` key to the schema.

Its group in Settings is made from what the provider says about itself. Add its request to `MoreServices` in the tests.

---

## How to Test Edits

### In Docker
`./tests/run.sh` runs every test in a real GNOME Shell 46 (`UBUNTU=26.04 ./tests/run.sh` uses GNOME 50; the versions are listed in `tests/Dockerfile`), and `./tests/app.sh` opens the extension in a window. Both use your current code, and neither installs anything. The parts of `lib/` that do not need GNOME Shell also have quick tests: `gjs -m tests/markup.test.js`, `prompt.test.js` and `http.test.js`.

### On Your Own Desktop
```bash
./reload.sh
```

This installs the current code, turns the extension off and on, and prints its recent messages. Changes to `stylesheet.css` show at once. GNOME keeps JavaScript in memory, so after changing a `.js` file, also restart GNOME Shell: press `Alt+F2` and enter `r` on X11, or log out and in on Wayland.

### Live Log Streaming
To watch live logs as you click buttons or press shortcuts:
```bash
journalctl /usr/bin/gnome-shell -f -o cat
```
Or filter specifically for AI Grammar Checker messages:
```bash
journalctl /usr/bin/gnome-shell -f -o cat | grep -i -E "grammar|gemini"
```

### Testing the Preferences Window
Open the GTK4/Libadwaita settings dialog anytime from your terminal:
```bash
gnome-extensions prefs ai-grammar-checker@bhupinder1151.github.io
```

### Inspecting Local Data
- **View saved history JSON**:
  ```bash
  cat ~/.local/share/grammar-assistant/history.json | jq .
  ```
- **Inspect current GSettings values**:
  ```bash
  gsettings list-recursively org.gnome.shell.extensions.bhupinder1151.grammar-assistant
  ```
- **Inspect stored GNOME Keyring secret**:
  ```bash
  secret-tool lookup xdg:schema org.gnome.shell.extensions.bhupinder1151.grammar_assistant provider gemini
  ```

---

## Preparing for the Final Product

Before publishing or sharing the extension, complete this checklist:

### 1. GNOME Extensions Review Guidelines Checklist

The official review team at [extensions.gnome.org (EGO)](https://extensions.gnome.org/) requires:
* [x] **No Unsolicited Network Calls**: API calls are only made when the user explicitly clicks "Correct", "Test Key" or "Load List". Never make background calls on startup or enable.
* [x] **No `eval()` or Function Constructors**: Code uses clean ES module imports without dynamic string execution.
* [x] **Clean Lifecycle on `disable()`**:
  - In `extension.js`, `disable()` must unbind all shortcuts (`Main.wm.removeKeybinding`).
  - Destroy top panel indicator (`this._indicator.destroy()`).
  - Disconnect all GSettings change signals.
  - Cancel any pending `GLib.timeout_add` timers.
* [x] **UUID Integrity**: UUID must match the directory name and metadata: `ai-grammar-checker@bhupinder1151.github.io`.
* [x] **No Plaintext Passwords in GSettings**: Handled via `Secret.password_store` in GNOME Keyring.

### 2. Version
The store sets the version number itself, so `metadata.json` has none.

### 3. Building the Distribution Package
To build the `.shell-extension.zip` package ready for upload:

```bash
./pack.sh
```

This generates:
`ai-grammar-checker@bhupinder1151.github.io.shell-extension.zip`

It verifies that all necessary subdirectories (`lib/`, `ui/`, `icons/`, `schemas/`, `stylesheet.css`) are bundled into the root of the archive without unwanted git or temporary files.

### 4. Submitting to GNOME Extensions Store
1. Go to [https://extensions.gnome.org/upload/](https://extensions.gnome.org/upload/).
2. Log in with your account.
3. Upload `ai-grammar-checker@bhupinder1151.github.io.shell-extension.zip`.
4. Provide the GitHub repository URL (`https://github.com/bhupinder1151/gnome-ai-grammar-checker`).
5. Submit for review! (Review usually takes 2–5 days).
