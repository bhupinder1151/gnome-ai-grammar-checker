# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository

GNEX Grammar Assistant is planned as a monorepo (see `agents.md`), but only `ubuntu-extension/` exists so far: a GNOME Shell 45/46 extension for Ubuntu 24.04, written in GJS with ES modules. The `website/`, `app/` and root `README.md` mentioned in `agents.md` have not been created.

Project rules from `agents.md`: never hardcode or log API keys, keep history strictly local, and keep API calls, UI rendering and storage in separate modules.

## Commands

Run from `ubuntu-extension/`. There is no package manager or linter. Only `lib/markup.js` has tests; everything else is checked in a running shell.

```bash
./install.sh   # compile schemas, copy to ~/.local/share/gnome-shell/extensions/<UUID>, enable
./reload.sh    # same copy, then disable/enable and grep recent shell logs
gjs -m tests/markup.test.js   # exits 1 on failure
./pack.sh      # build <UUID>.shell-extension.zip for extensions.gnome.org

gnome-extensions prefs gnex-grammar-assistant@bhupinder1151.github.io
journalctl /usr/bin/gnome-shell -f -o cat | grep -iE "grammar|gemini"
```

- **`reload.sh` does not pick up JS changes to already loaded modules.** GNOME Shell loads `extension.js` with a plain `import(uri)`, which is cached for the life of the shell process. CSS changes do apply. For changes to `extension.js`, `lib/` or `ui/`, restart the shell: `Alt+F2`, `r` on X11, or log out and in on Wayland.
- A first install under a new UUID also needs a shell restart before `gnome-extensions enable` can find it.
- The scripts copy with `cp -r`, so files deleted or renamed in the repo remain in the installed directory.
- `*.zip` and `schemas/gschemas.compiled` are generated and gitignored. `grammar-assistant@…zip` is from an older UUID; the current one is `gnex-grammar-assistant@…`.

## Architecture

The code runs in two separate processes that share only GSettings, the GNOME Keyring and the history file:

- **Shell process**: `extension.js` (panel button, popup, tabs, global shortcut) uses St/Clutter. It must not import Gtk or Adw.
- **Preferences process**: `prefs.js` uses Gtk4/Adw. It must not import St, Clutter or Shell.

Modules in `lib/` are imported by both, so they may only use neutral libraries (Gio, GLib, Soup, Secret).

Request flow: `AssistantView._onSubmit` → `GrammarService.fixGrammar` → read provider and model from GSettings → `SecretService.getApiKey` → provider from `AIProviderFactory` → `HistoryService.addEntry` → the view renders the result, and a callback wired in `extension.js` refreshes `HistoryView`.

Views are plain classes exposing an `actor` property, not GObject subclasses.

### Couplings that span files

- **Gemini response format**: `SYSTEM_INSTRUCTION` in `geminiProvider.js` requests a code block followed by a two-column `| Original | Corrected |` table, or "No errors found". `_parseResponse` in the same file splits on the code block. The table is saved to history but not displayed.
- **Marks**: the changes shown come from `diffTexts` in `lib/markup.js`, which compares the typed and corrected text, not from Gemini's table. Mark colours are constants there because Pango markup cannot use `stylesheet.css`; keep them in step with the palette listed at the top of that file.
- **Late replies**: `AssistantView` cancels its `Gio.Cancellable` on Cancel, when a history entry is opened, and on destroy. Check it after every `await` before touching widgets.
- **Model list**: the selectable models are `defaultModels` in `prefs.js`. Opening preferences resets any saved model not in that list to `gemini-3.5-flash-lite`. That default is repeated in `prefs.js`, `grammarService.js` and the gschema, while `geminiProvider.js` falls back to `gemini-3.8-flash`.
- **Adding a provider**: subclass `BaseAIProvider` and register it in `providerFactory.js`. `GrammarService` also needs work, since it always reads the `gemini-model` key, and `prefs.js` is hardwired to Gemini. Unregistered provider IDs silently fall back to the Gemini provider, but the API key is still looked up under the requested ID.
- **`testConnection`** reports failure by returning `{ success: false, message }`, whereas `fixGrammar` throws.

### Known gaps

- `HistoryService` caches entries in memory per process. Clearing history from preferences does not invalidate the shell's cache, so the next correction can write the old entries back.
- The `history-max-items` setting is not wired up; `HistoryService` always uses its constructor default of 100.

### GNOME 46 constraints

- `St.ScrollView` needs a scrollable child set with `set_child()`, not `add_child()`. This is why the entry and result sit in an `St.BoxLayout`. Wrapped text does not report its full height there, so `_queueFit` sets it by hand.
- `disable()` must undo everything `enable()` does: keybinding, signals, timeouts and actors. This is required for extensions.gnome.org review, as is making network calls only on explicit user action.

## Existing docs

`ubuntu-extension/DEVELOPER_GUIDE.md` maps UI elements to the code and CSS that control them, but parts are out of date; trust the code over it. Known errors: `AVAILABLE_MODELS` in `grammarService.js` does not exist, the prompt excerpt shows a three-column format, the multi-resolution icons are missing, and the `secret-tool` command uses an attribute that is never stored (the only one is `provider`). `ARCHITECTURE_AND_PRD.md` is the original design document, and its interface signatures and file paths differ from the implementation.
