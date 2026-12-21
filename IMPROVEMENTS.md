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
