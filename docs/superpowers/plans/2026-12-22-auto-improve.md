# Auto-improve Plan (22 Dec 2026, 3:15 to 4:50 AM)

**Goal:** small, tested improvements: bugs first, then tests, then code quality.
**How:** one failing test, the smallest fix, the full Docker suite, one commit, one line in `IMPROVEMENTS.md`.

## Bugs
- [x] 1. Typing a shortcut can bind a plain letter such as `g` and block it everywhere. Require Ctrl, Alt or Super, or a function key.
- [x] 2. The shortcut opens the popup but does not close it.
- [x] 3. If history cannot be saved, the correction is lost. Show it anyway.
- [x] 4. A damaged history file is overwritten, and one bad entry breaks the list.
- [x] 5. The history file can be read by other users of the computer.
- [x] 6. Locking the screen disables the extension and loses the typed text.
- [x] 7. Settings messages containing `<`, `>` or `&` show up empty.
- [x] 8. Replies with real line breaks inside JSON strings are rejected.
- [x] 9. OpenRouter 403 (refused text) is reported as a bad key; blocked Gemini text as an empty reply.
- [x] 10. "Test Key" fails when a retired Gemini model is saved.
- [x] 11. Mistakes are listed even when the text did not change.

## Then
- [x] 12. "Clear all" deletes everything with one click. Ask for a second click.
- [x] 13. Check that the release package contains every file the extension needs.
- [x] 14. The history limit has no control in Settings.
- [x] 15. Remove dead code.
