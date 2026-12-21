# GNEX Grammar Assistant — Developer & Customization Guide

Welcome to the complete developer and maintenance handbook for **GNEX Grammar Assistant** (`gnex-grammar-assistant@bhupinder1151.github.io`).

This guide explains:
1. **[Where and What to Edit](#where-and-what-to-edit)** — Complete map of every component (icons, text box, buttons, cards, diffs, settings, AI prompts).
2. **[How to Test Edits](#how-to-test-edits)** — Instant inner-loop reload workflow and live debugging.
3. **[Preparing for the Final Product](#preparing-for-the-final-product)** — Versioning, packaging, and submitting to the GNOME Extensions Store (EGO).

---

## Codebase Architecture Map

Here is the directory structure and the responsibility of each file:

```text
ubuntu-extension/
├── metadata.json           # Extension UUID, supported GNOME versions, metadata
├── extension.js            # Top-panel indicator, popup window, shortcut binder, lifecycle
├── prefs.js                # Preferences window (GTK4 / Libadwaita)
├── stylesheet.css          # Visual styling for the popup, cards, buttons, and diffs
├── reload.sh               # 1-second development reload script
├── pack.sh                 # Distribution packager for extensions.gnome.org
├── install.sh              # Full local installation and compilation script
├── icons/                  # Circular top-panel badge icons (16px to 256px)
│   ├── grammar-assistant.png
│   └── grammar-assistant-[16|24|32|48|64|128|256].png
├── lib/
│   ├── grammarService.js   # Orchestrator & model auto-healing coordinator
│   ├── historyService.js   # Offline local history storage (~/.local/share/grammar-assistant/)
│   ├── secretService.js    # GNOME Keyring encrypted credential vault (libsecret)
│   └── providers/
│       ├── baseProvider.js # Abstract base class for AI providers
│       ├── geminiProvider.js # Gemini 3.x async Soup 3.0 HTTP client & prompt
│       └── providerFactory.js # Multi-AI provider factory (Gemini, Claude, OpenAI)
├── schemas/
│   └── org.gnome.shell.extensions.bhupinder1151.grammar-assistant.gschema.xml
└── ui/
    ├── assistantView.js    # Input box, action buttons, corrected card, diff table
    └── historyView.js      # Browse past queries, copy old results, delete items
```

---

## Where and What to Edit

### 1. Top Panel Icon & Indicator

#### A. Replacing the Icon Image
- **Directory**: `icons/`
- **Main file**: `icons/grammar-assistant.png` (64x64 or 128x128 PNG)
- **Multi-res variants**: `icons/grammar-assistant-[16|24|32|48|64|128|256].png`
- **Design rule**: Use a circular shape with transparent background outside the circle. Keep the inner artwork high-contrast so it stands out against dark top panels.
- **Regenerating sizes**: You can quickly generate all downscaled sizes from a high-res source using Python:
  ```bash
  python3 -c "
  from PIL import Image
  src = Image.open('icons/grammar-assistant-256.png')
  for s in [16, 24, 32, 48, 64, 128]:
      src.resize((s, s), Image.Resampling.LANCZOS).save(f'icons/grammar-assistant-{s}.png')
  src.resize((64, 64), Image.Resampling.LANCZOS).save('icons/grammar-assistant.png')
  "
  ```

#### B. Indicator Size and Behavior in GNOME Shell
- **File**: `extension.js`
- **Lines ~24–33**:
  ```javascript
  const iconPath = GLib.build_filenamev([this.path, 'icons', 'grammar-assistant.png']);
  const icon = new St.Icon({
      gicon: new Gio.FileIcon({ file: Gio.File.new_for_path(iconPath) }),
      style_class: 'system-status-icon',
      icon_size: 20, // <-- Edit icon pixel size here (e.g. 18, 20, 22)
  });
  ```
- **Popup menu width & padding**: In `stylesheet.css`:
  ```css
  .grammar-popup-container {
      width: 480px;  /* <-- Change total popup width */
      padding: 12px;
      spacing: 10px;
  }
  ```

---

### 2. Text Input Card & Entry Box

- **File**: `ui/assistantView.js` (lines ~26–85)
- **Styling**: `stylesheet.css` (lines ~45–70)

| What to change | Where to edit | Code / Property |
| :--- | :--- | :--- |
| **Placeholder Hint** | `ui/assistantView.js` (~line 39) | `hint_text: 'Paste or type text to check and fix (Ctrl+Enter to submit)...'` |
| **Box Height & Overflow** | `stylesheet.css` (`.grammar-entry-scroll`) | `height: 95px;` (Change to `120px` if you want a taller box) |
| **Background & Border** | `stylesheet.css` (`.grammar-entry-scroll`) | `background-color: rgba(255, 255, 255, 0.08);`<br>`border: 1px solid rgba(255, 255, 255, 0.15);` |
| **Focus Blue Glow** | `stylesheet.css` (`.grammar-entry-focused`) | `border-color: #3584e4; box-shadow: inset 0 0 0 1px #3584e4;` |
| **Font Size & Color** | `stylesheet.css` (`.grammar-text-entry`) | `font-size: 13px; color: #ffffff;` |
| **Submit Hotkey** | `ui/assistantView.js` (~lines 50–57) | Checks for `Clutter.KEY_Return` + `CONTROL_MASK` (Ctrl+Enter) |
| **Character Counter** | `ui/assistantView.js` (~line 65) | `this._charCountLabel.set_text(...)` |

> [!IMPORTANT]
> In GNOME Shell 46, `St.ScrollView` requires its scrollable child to implement the `StScrollable` interface. That is why `this._entry` is wrapped inside an `St.BoxLayout` (`entryBox`), and set via `this._entryScroll.set_child(entryBox)`. Never replace `set_child` with `add_child`.

---

### 3. Action Buttons ("Fix Grammar" & "Clear")

- **File**: `ui/assistantView.js` (lines ~86–120)
- **Styling**: `stylesheet.css` (lines ~75–105)

| What to change | Where to edit | Code / Property |
| :--- | :--- | :--- |
| **"Fix Grammar" Label** | `ui/assistantView.js` | `this._submitBtn = new St.Button({ label: 'Fix Grammar' });` |
| **Loading Text** | `ui/assistantView.js` (`_setLoading`) | `this._submitBtn.set_label(loading ? 'Fixing...' : 'Fix Grammar');` |
| **Primary Button Color** | `stylesheet.css` (`.grammar-submit-btn`) | `background-color: #3584e4;` (Hover: `#1c71d8`) |
| **Clear Button Action** | `ui/assistantView.js` (`_onClear`) | Clears entry text and hides error status |
| **Clear Button Color** | `stylesheet.css` (`.grammar-clear-btn`) | `color: #deddda;` (Hover: `rgba(255, 255, 255, 0.08)`) |

---

### 4. Corrected Text Output Card

- **File**: `ui/assistantView.js` (lines ~140–205)
- **Styling**: `stylesheet.css` (lines ~120–180)

| What to change | Where to edit | Details |
| :--- | :--- | :--- |
| **Card Container** | `stylesheet.css` (`.grammar-corrected-card`) | Border color (`rgba(53, 132, 228, 0.32)`), background tint, padding |
| **Collapse Toggle Header** | `ui/assistantView.js` (`_toggleCorrectedCard`) | Toggles `_correctedBodyBox.visible` and arrow label (`▾ Corrected Text` vs `▸ Corrected Text`) |
| **Default State** | `ui/assistantView.js` (~line 182) | `visible: true` (uncollapsed by default when results arrive) |
| **Copy Button Label** | `ui/assistantView.js` (`_onCopy`) | Switches `Copy` -> `Copied!` for 2 seconds (strictly no emojis) |
| **Copy Button Reset Timeout** | `ui/assistantView.js` (~line 430) | `GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, ...)` |
| **Max Height & Scroll** | `stylesheet.css` (`.grammar-corrected-scroll`) | `max-height: 180px;` (Sets max visible lines before scrolling) |
| **Result Typography** | `stylesheet.css` (`.grammar-result-text`) | `font-size: 13.5px; line-height: 1.45; color: #ffffff;` |

---

### 5. Changes Summary & Diff View

- **File**: `ui/assistantView.js` (lines ~205–235 and `_renderChanges` ~lines 340–400)
- **Styling**: `stylesheet.css` (lines ~180–240)

| What to change | Where to edit | Details |
| :--- | :--- | :--- |
| **Collapsible Button** | `ui/assistantView.js` (`_toggleChangesExpander`) | Toggles `▸ View Changes` vs `▾ Hide Changes` |
| **Default State** | `ui/assistantView.js` (~line 228) | `visible: false` (collapsed by default to conserve space) |
| **Diff Parser** | `ui/assistantView.js` (`_renderChanges`) | Parses markdown table lines `| Original | Corrected | Reason |` returned by Gemini |
| **Badge Colors** | `stylesheet.css` | `.grammar-change-original` (`#f66151` red strike-through)<br>`.grammar-change-corrected` (`#33d17a` green text)<br>`.grammar-change-reason` (`#9a9996` gray explanation) |
| **Max Height & Scroll** | `stylesheet.css` (`.grammar-changes-scroll`) | `max-height: 180px;` |

---

### 6. Local History Tab & Storage

- **UI File**: `ui/historyView.js`
- **Backend File**: `lib/historyService.js`
- **Styling**: `stylesheet.css` (`.grammar-history-*`)

| What to change | Where to edit | Details |
| :--- | :--- | :--- |
| **History File Path** | `lib/historyService.js` (~line 18) | Default: `~/.local/share/grammar-assistant/history.json` |
| **Max Stored Items** | `schemas/...gschema.xml` | Key `history-max-items` (default `100`) |
| **Row Rendering** | `ui/historyView.js` (`_createEntryRow`) | Displays timestamp, preview text, Copy button, and Delete button |
| **Clear All Action** | `ui/historyView.js` (`_onClearAll`) | Empties the history JSON file and refreshes the list |

---

### 7. Settings / Preferences Window (Adwaita)

- **File**: `prefs.js`
- **Schema**: `schemas/org.gnome.shell.extensions.bhupinder1151.grammar-assistant.gschema.xml`

| What to change | Where to edit | Details |
| :--- | :--- | :--- |
| **Default Model** | `schemas/...gschema.xml` (~line 11) | Change `<default>'gemini-3.5-flash-lite'</default>` |
| **Available Models List** | `lib/grammarService.js` (`AVAILABLE_MODELS`) | Add or update models (e.g. `gemini-3.8-flash`, `gemini-3.7-flash`) |
| **Encrypted Keyring Schema** | `lib/secretService.js` | GNOME Keyring schema `org.gnome.shell.extensions.bhupinder1151.grammar-assistant.key` |
| **Test Connection Logic** | `prefs.js` (`testConnectionBtn`) | Sends a lightweight ping to Gemini using the entered/saved key |
| **Shortcut Configuration** | `prefs.js` (`shortcutEntryRow`) | Parses GTK accelerators and saves to GSettings `shortcut-toggle` |
| **About & Credits Group** | `prefs.js` (lines ~260–275) | Contains "GNEX Grammar Assistant Extension" and **"Made using AI and me" / "Bhupinder Singh"** |

---

### 8. AI Prompt & Multi-Provider Engine

- **Active Provider**: `lib/providers/geminiProvider.js`
- **Base Interface**: `lib/providers/baseProvider.js`
- **Coordinator**: `lib/grammarService.js`

#### Customizing the Proofreading Behavior:
In `lib/providers/geminiProvider.js` (~lines 10–35), edit `SYSTEM_INSTRUCTION`:
```javascript
const SYSTEM_INSTRUCTION = `You are a professional grammar and writing clarity assistant.
Your task is to fix grammar, spelling, punctuation, phrasing, and readability.

CRITICAL RULES:
1. Preserve the user's original voice, tone, and formatting.
2. Return your answer in exactly two parts:
   ### Corrected Text
   [clean corrected text here]
   ### Changes Made
   | Original | Corrected | Reason |
   | ... | ... | ... |
`;
```

#### Adding New AI Providers (OpenAI / Claude / DeepSeek / Ollama):
1. Create a new provider file: `lib/providers/openaiProvider.js` extending `BaseProvider`.
2. Implement `async fixGrammar(text)` and `async testConnection()`.
3. Register the provider in `lib/providers/providerFactory.js`.
4. Add the provider key to `schemas/...gschema.xml`.

---

## How to Test Edits

### The 1-Second Reload Cycle (Inner Loop)
Whenever you make any changes to `.js`, `.css`, `.xml`, or `icons`, run:

```bash
cd ubuntu-extension
./reload.sh
```

`./reload.sh` automatically:
1. Recompiles the GSettings schema (`glib-compile-schemas`).
2. Syncs updated files to `~/.local/share/gnome-shell/extensions/gnex-grammar-assistant@bhupinder1151.github.io/`.
3. Toggles GNOME Shell to reload the extension without logging out.
4. Checks the system journal for any GNOME Shell errors.

### Live Log Streaming
To watch live logs as you click buttons or press shortcuts:
```bash
journalctl /usr/bin/gnome-shell -f -o cat
```
Or filter specifically for GNEX Grammar Assistant messages:
```bash
journalctl /usr/bin/gnome-shell -f -o cat | grep -i -E "grammar|gemini"
```

### Testing the Preferences Window
Open the GTK4/Libadwaita settings dialog anytime from your terminal:
```bash
gnome-extensions prefs gnex-grammar-assistant@bhupinder1151.github.io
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
  secret-tool lookup app org.gnome.shell.extensions.bhupinder1151.grammar-assistant provider gemini
  ```

---

## Preparing for the Final Product

Before publishing or sharing the extension, complete this checklist:

### 1. GNOME Extensions Review Guidelines Checklist

The official review team at [extensions.gnome.org (EGO)](https://extensions.gnome.org/) requires:
* [x] **No Unsolicited Network Calls**: API calls are only made when the user explicitly clicks "Fix Grammar" or "Test Connection". Never make background calls on startup or enable.
* [x] **No `eval()` or Function Constructors**: Code uses clean ES module imports without dynamic string execution.
* [x] **Clean Lifecycle on `disable()`**:
  - In `extension.js`, `disable()` must unbind all shortcuts (`Main.wm.removeKeybinding`).
  - Destroy top panel indicator (`this._indicator.destroy()`).
  - Disconnect all GSettings change signals.
  - Cancel any pending `GLib.timeout_add` timers.
* [x] **UUID Integrity**: UUID must match the directory name and metadata: `gnex-grammar-assistant@bhupinder1151.github.io`.
* [x] **No Plaintext Passwords in GSettings**: Handled via `Secret.password_store` in GNOME Keyring.

### 2. Version Bumping
When releasing an update, increment the `"version"` integer in `metadata.json`:
```json
{
  "uuid": "gnex-grammar-assistant@bhupinder1151.github.io",
  "name": "GNEX Grammar Assistant",
  "version": 2
}
```

### 3. Building the Distribution Package
To build the `.shell-extension.zip` package ready for upload:

```bash
cd ubuntu-extension
./pack.sh
```

This generates:
`gnex-grammar-assistant@bhupinder1151.github.io.shell-extension.zip`

It verifies that all necessary subdirectories (`lib/`, `ui/`, `icons/`, `schemas/`, `stylesheet.css`) are bundled into the root of the archive without unwanted git or temporary files.

### 4. Submitting to GNOME Extensions Store
1. Go to [https://extensions.gnome.org/upload/](https://extensions.gnome.org/upload/).
2. Log in with your account.
3. Upload `gnex-grammar-assistant@bhupinder1151.github.io.shell-extension.zip`.
4. Provide the GitHub repository URL (`https://github.com/bhupinder1151/gnex-grammar-assistant`).
5. Submit for review! (Review usually takes 2–5 days).
