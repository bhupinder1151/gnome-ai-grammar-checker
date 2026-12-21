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
