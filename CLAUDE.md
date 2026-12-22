# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository

AI Grammar Checker is an extension for GNOME Shell 46 and newer, written in GJS with ES modules. The public repo is `bhupinder1151/gnome-ai-grammar-checker`; `README.md` is for users. A website or app, if they ever come, get their own repos.

Project rules: never hardcode or log API keys, keep history strictly local, and keep API calls, UI rendering and storage in separate modules.

## Commands

There is no package manager or linter. End-to-end tests drive the extension in a headless GNOME Shell inside Docker, with a fake AI server and a real keyring.

```bash
./install.sh   # compile schemas, copy to ~/.local/share/gnome-shell/extensions/<UUID>, enable
./reload.sh    # same copy, then disable/enable and grep recent shell logs

./tests/run.sh                  # all tests; logs and screenshots in tests/output
./tests/run.sh Popup.test_cancel   # one group or one test
UBUNTU=26.04 ./tests/run.sh     # a newer GNOME (24.10: 47, 25.04: 48, 25.10: 49, 26.04: 50, 26.10: 51)
MONKEY_SEED=5 ./tests/run.sh RandomUse   # press random buttons in another order
OPENROUTER_API_KEY=... ./tests/run.sh Live   # ask a real free model
gjs -m tests/markup.test.js     # JS tests without Docker (also prompt and http)
./tests/app.sh                  # open the extension in a window (needs X11)

./pack.sh      # build <UUID>.shell-extension.zip for extensions.gnome.org

gnome-extensions prefs ai-grammar-checker@bhupinder1151.github.io
journalctl /usr/bin/gnome-shell -f -o cat | grep -iE "grammar|gemini"
```

- **`reload.sh` does not pick up JS changes to already loaded modules.** GNOME Shell loads `extension.js` with a plain `import(uri)`, which is cached for the life of the shell process. CSS changes do apply. For changes to `extension.js`, `lib/` or `ui/`, restart the shell: `Alt+F2`, `r` on X11, or log out and in on Wayland.
- A first install under a new UUID also needs a shell restart before `gnome-extensions enable` can find it.
- `*.zip` and `schemas/gschemas.compiled` are generated and gitignored. `grammar-assistant@…zip` is from an older UUID; the current one is `ai-grammar-checker@…`.
- The schema ID, keyring schema and data folder still say `grammar-assistant`, so that keys and history from older versions carry over. Do not rename them.

## Architecture

The code runs in two separate processes that share only GSettings, the GNOME Keyring and the history file:

- **Shell process**: `extension.js` (panel button, popup, tabs, global shortcut) uses St/Clutter. It must not import Gtk or Adw.
- **Preferences process**: `prefs.js` uses Gtk4/Adw. It must not import St, Clutter or Shell.

Modules in `lib/` are imported by both, so they may only use neutral libraries (Gio, GLib, Soup, Secret).

Request flow: `AssistantView._submit` → `GrammarService.fixGrammar` → key from `SecretService` → `buildPrompt` → `provider.complete` → `parseReply` → `HistoryService.addEntry`. `addEntry` returns `{ entry, saved }`: a correction is shown even when it could not be saved. `HistoryView` is built only while it is visible.

Views are plain classes exposing an `actor` property, not GObject subclasses.

### Couplings that span files

- **Reply format**: `lib/prompt.js` holds both the JSON format asked for and `parseReply`, which reads it. All providers share it. `notes` (mistakes, alternatives, tip) is saved in history; entries from older versions do not have it.
- **Marks**: the changes shown come from `diffTexts` in `lib/markup.js`, which compares the typed and corrected text, not from the AI's `mistakes` list, so the two can differ. The red of struck words is a constant there because Pango markup cannot use `stylesheet.css`; keep it in step with the palette at the top of that file.
- **Theme**: surfaces, buttons and the accent colour come from the desktop theme through its classes (`button`, `button flat`, `button default`), so do not set colours for them. `extension.js` reads the theme's text colour on `style-changed`, sets `gnex-dark` and calls `AssistantView.setDark`. Every own colour needs a light and a dark value; the `Look` tests check the contrast.
- **Panel icon**: GNOME recolours only the fills of a `-symbolic.svg`, so it must not use strokes.
- **Setup**: when the popup opens, `extension.js` asks `GrammarService.isReady` and shows `SetupView` instead of the sheet if the chosen service cannot be used yet. `saveKey` rejects a key only if the error has `badKey`.
- **Selected text** is read only in `AssistantView._onPaste`, on a click. The store forbids a default shortcut that reads the clipboard, so do not read it when the popup opens.
- **Late replies**: `AssistantView` cancels its `Gio.Cancellable` on Cancel, when a history entry is opened, and on destroy. Check it after every `await` before touching widgets.
- **Providers** (`lib/providers/`): most services share `ChatProvider` (OpenAI's format). Claude and Gemini have their own, because Claude rejects `temperature` and `json_object`, and both need their thinking kept short. Model names go out of date within weeks: the defaults are only a start, and `fetchModels` loads the real list. The first provider in the factory is the default service.
- **Sign-in** (`lib/browserSignIn.js`): OAuth with PKCE for OpenRouter. It listens on localhost, only after a click and only until the answer, and accepts only an answer with the right `state`. Never put a shared API key in the code instead: the repo and the package are public.
- **Own service**: `CustomProvider` allows `http://` only for this computer, so that keys and text never cross a network unencrypted.
- **Provider IDs** are used for the `active-provider` value, the `<id>-model` setting and the keyring attribute. `DEVELOPER_GUIDE.md` lists the steps for adding one.
- **OpenRouter**: "Automatic" sends a chain of free models, because single ones are often rate-limited. Reasoning is turned off, since it takes replies from about 5 seconds to 40; models that require it are retried with it on.
- **HTTP status**: use `message.status_code`. `get_status()` throws for codes Soup does not list, such as 429.
- **History** is read from disk every time, because the preferences process can change the file too. Entries that `isUsable` rejects are never shown, and the old file is kept as `history.json.damaged-<time>` before it is overwritten.
- **Screen lock** disables extensions, so `disable()` keeps the sheet's `state` in memory and `_buildMenu` restores it.
- **Focus**: only take keyboard focus while the actor is mapped. Otherwise a late reply takes the keyboard from the app in use. When a focused actor is destroyed or hidden, move the focus on.

### GNOME constraints

- GNOME 51 removed `vertical` from `St.BoxLayout`, and 46 and 47 do not know `orientation`. Use `createVerticalBox` from `ui/verticalBox.js`.
- `tests/run.sh` finds the test groups itself: every `class` in `tests/test_extension.py` with tests in it, except `Live`.
- GNOME 45 is not supported: its `St.ScrollView` has no `get_vadjustment()`, and nothing here has been tested on it.
- `St.ScrollView` needs a scrollable child set with `set_child()`, not `add_child()`. This is why the entry and result sit in an `St.BoxLayout`. Wrapped text does not report its full height there, so `_queueFit` sets it by hand.
- `disable()` must undo everything `enable()` does: keybinding, signals, timeouts and actors. This is required for extensions.gnome.org review, as is making network calls only on explicit user action.

## Existing docs

`DEVELOPER_GUIDE.md` maps UI elements to the code and CSS that control them. `BASICS.md` introduces GNOME extensions. `docs/superpowers/` holds dated plans, which are not kept up to date.
