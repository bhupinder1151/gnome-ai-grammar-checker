# Improvements

Changes made on the `auto-improve` branch, newest last. Decisions made without asking are marked **Choice**.

- 03:17 Fixed the settings field that could turn a plain letter such as `g` into the global shortcut and block that key everywhere, and made the shortcut close the popup as well as open it.
- 03:19 Made history safer: a correction is still shown if it cannot be saved, a damaged file is kept as a copy instead of overwritten, one bad entry no longer hides the rest, and only you can read the file.
- 03:20 Text or a result on the sheet is still there after the screen was locked. **Choice**: it is kept in memory only, never written to disk.
- 03:20 AI replies: real line breaks inside a reply are accepted, refused text is reported as refused (not as a bad key or an empty reply), a retired Gemini model no longer breaks "Test Key", and unchanged text never lists mistakes.
- 03:20 Settings messages containing `<`, `>` or `&` are shown instead of appearing empty.
- 03:22 Clearing the history now asks first, in the popup (second click) and in Settings (dialog). Before, one click deleted everything.
- 03:22 Added "Corrections to Keep" to Settings; the limit existed but could not be changed there.
- 03:22 Added a test that the release package contains exactly the extension's files. It was already correct.
- 03:23 Opening a history entry no longer throws away text you had not sent; "Clear" brings it back.
- 03:23 Long texts now get marks too (tested with 4,000 words). Before, texts over about 700 words often had none. Also added tests for emoji, Arabic, Hindi, Chinese and very long words.
- 03:26 Settings messages now appear at once instead of waiting up to 5 seconds for the previous one. Added tests for "Test Key" and "Load List".
- 03:29 A fresh code review ran on the whole branch. The next lines fix what it found; each problem was first reproduced with a test.
- 03:29 An answer that arrives while the popup is closed no longer takes the keyboard away from the app you are typing in.
- 03:29 The sheet's focus outline works, a double-click no longer clears the history, and history entries that cannot be shown are kept in a copy.
- 03:29 Large histories load 50 entries at a time, and the list is only built when you open it. The longest possible pause while comparing texts is about four times shorter.
- 03:29 Marks are now precise in Japanese, Chinese and Thai, also when mixed with English words.
- 03:31 Keyboard use: buttons scroll into view when focused, and deleting a history entry moves on to the next one.
- 03:31 **Choice**: removed GNOME 45 from the supported versions. The popup uses functions that GNOME 45 does not have, and it was never tested there. Ubuntu 24.04 (GNOME 46) is not affected.
- 03:31 The extension's description now says that text is sent to the chosen AI service and that Copy uses the clipboard.
- 03:31 `tests/app.sh` keeps the display cookie in a private folder, so other users of the computer cannot read it.
- 03:32 Security: requests no longer follow redirects, which would have sent your API key and text to another address. Added direct tests for the networking code.
- 03:32 When the AI service itself is down, the message now says so instead of "HTTP 503".
- 03:34 `install.sh` says what to do when GNOME has not found the extension yet, instead of "Installation complete!", and removes files deleted from the source. `reload.sh` reuses it, and the docs no longer claim it reloads JavaScript.
- 03:35 Opening the popup on the History tab shows the current list, also after clearing it in Settings.
- 03:35 Testing a key you have not saved yet now reminds you to save it.
- 03:35 Damaged history entries without an ID can no longer be deleted together by accident.
- 03:37 New checks found no problems: 5,000 random texts with odd characters, and turning the extension on and off 15 times without leaving anything behind.
- 03:39 "Show older" moves the keyboard focus to the first newly shown entry, and one history entry with an impossible date no longer stops the whole list from showing.
- 03:39 Checked that the popup fits the screen with text 1.5 times larger, and that an error leaves the keyboard focus in the popup.
- 03:41 Replies where the AI adds comments or a draft around its answer can now be read, and a broken reply cannot freeze the desktop.
- 03:41 If the keyring cannot be opened, the message says so in plain words.
- 03:41 Corrected the guides: removed icon sizes that do not exist, wrong line numbers, and the claim that turning the extension off and on loads changed JavaScript.
- 03:47 A second code review ran on the newer changes. The next lines fix what it found; each problem was reproduced with a test.
- 03:47 `install.sh` could have deleted the source code if the installed extension was a link to this folder. It now notices the link and copies nothing. This never happened here, because no such link exists.
- 03:47 Unsent texts are all kept when you open several history entries in a row. "Clear" brings them back one by one.
- 03:47 An unfinished draft inside an AI reply is never shown as the correction.
- 03:47 A double-click on the bin deletes one history entry, not two. The history opens with 50 entries again after "Show older". A timestamp that is too large no longer blocks the history.
- 03:47 Known limit: deleting a single entry does not remove its text from a copy kept from a damaged file. "Clear all" does.
- 03:49 Tested the tests: of 79 deliberate faults in the text comparison, reply reading and networking code, 70 were caught. Added checks for the 5 real gaps; the other 4 faults change nothing you could notice.
- 03:50 Screen readers now get a name for the text box, and each delete button says which entry it deletes.
- 03:55 Checked the popup's tests with 9 deliberate faults and added tests for the 5 real gaps. One showed that GNOME follows shortcut changes by itself, so our own code for that is gone.
- 03:58 Read the GNOME extension store's current rules and added a test for those that can be checked. AI-assisted code is allowed there, but you must be able to explain it, and unnecessary code is rejected.
- 03:58 Shorter code with the same behaviour in `extension.js` and `secretService.js`. The version number is gone from `metadata.json`, because the store sets it.
- 03:58 **Choice**: moved the unused `grammar-assistant-symbolic.svg` to `ubuntu-extension/design/`, so that it is not in the package. Nothing was deleted.
- 03:59 Marked the two original design documents as such, because the finished code differs from them.
- 04:01 A third code review covered the latest changes and found no crashes. The next two lines fix what it found.
- 04:01 A draft or fragment from a broken AI reply is now rejected in every case the review found, and good answers next to code or templates are accepted again.
- 04:01 Unsent text is kept when you open a history entry, unless exactly that text is still in the history.
- 04:03 Repeated the check with deliberate faults after those changes: 75 of 81 are caught, and the other 6 change nothing you could notice.
- 04:06 Added a test that presses random buttons while answers arrive late. 13 different orders, about 1,950 actions, found no errors. Unreadable AI replies are now rejected twice as fast.
- 04:11 Checked settings, storage and AI services with 11 deliberate faults. 8 were not caught, so they have tests now. Also corrected "1 free models available".

## 22 Dec 2026, after the first-time user review
- 16:56 New name: AI Grammar Checker. The internal storage names stay the same, so an existing history and key carry over.
- 16:56 First-time setup: without a key, the popup shows two steps, a "Get free key" button and a field for the key.
- 16:56 "Use selected text" puts the text you selected (or copied) in any app on the sheet. It is only read when you click, because the store does not allow a default shortcut that reads the clipboard.
- 16:56 Marks have their spaces in the right place: "office ~~and~~, but" instead of "office~~and~~ , but".
- 17:06 Tested on GNOME 46, 47, 48, 49 and 50: all 87 tests pass on each, without changes to the code.
- 17:06 New README for users with screenshots, a new store description, and the GPL-2.0-or-later licence.
- 17:34 The popup follows the desktop theme: dark or light, with its accent colour (your choice, instead of the fixed blue). It also changes while it is open.
- 17:34 White one-colour icon in the top bar, like the other GNOME icons. The coloured one moved to design/ for the store page.
- 17:46 Menus in Settings show full names, such as "Simple workplace English", instead of cutting them with "…".

## 22 Dec 2026, more AI services
- 18:21 Gemini: new models (Helium, Hydrogen, Neon, Carbon). 3.6 and 3.7 Flash are being retired, so they now use 3.8 Flash.
- 18:21 Sign in with OpenRouter in the browser, instead of copying a key. OpenRouter is now the default service.
- 18:21 New services: OpenAI, Claude, Groq, Mistral, and any other service with the OpenAI format, such as Ollama on your own computer.
- 18:21 **Choice** No shared API key in the extension. The code is public, so anyone could copy the key, and all users would share one daily limit.
- 18:28 Open question: on GNOME 48, one test run froze for a few seconds, once. 19 more runs and 200 stress rounds did not freeze, so the cause is unknown.

## 22 Dec 2026, clean-up
- 18:55 Works on GNOME 51, which removed a layout option the popup used. All 107 tests pass on GNOME 46 to 51.
- 18:55 The licence is now in the store package and in the installed copy.
- 18:55 The code moved from `ubuntu-extension/` to the main folder, because a website or app would get its own repo.
- 18:55 Removed `agents.md`, `ARCHITECTURE_AND_PRD.md` and `GEMINI_API_GUIDE.md`, which no longer matched the code. The rules that still count are in `CLAUDE.md`.
- 18:55 `tests/run.sh` finds the test groups itself.
