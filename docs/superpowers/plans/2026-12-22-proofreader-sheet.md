# Proofreader's Sheet Implementation Plan

**Goal:** show the correction on one sheet with changes marked in place.
**Architecture:** `lib/markup.js` (pure JS) compares texts and builds Pango markup; the St views only render it.
**Tech Stack:** GJS, St/Clutter, GNOME 45/46.
**Spec:** `docs/superpowers/specs/2026-12-22-proofreader-sheet-design.md`

## Review Focus
- `<`, `&` and control characters in user text: shown literally.
- Hindi/Punjabi vowel signs: words are not split.
- Very long text: clean result, no shell freeze.
- Cancel, or opening history during a request: the late reply is ignored.
- Disabling during a request or "Copied" timer: no access to destroyed widgets.

## Tasks
- [x] 1. `lib/markup.js`: `diffTexts(original, corrected) -> segments|null`, `countChanges(segments)`, `toPangoMarkup(segments, showMarks)`, `escapeMarkup(text)`. Test: `gjs -m tests/markup.test.js`.
- [x] 2. `ui/assistantView.js`: writing and result states, `showEntry(entry)`, `focusInput()`, `destroy()`.
- [x] 3. `ui/historyView.js`: date groups, `onOpen(entry)` callback, `destroy()`.
- [x] 4. `extension.js` wiring and `stylesheet.css`.
- [x] 5. Load in an isolated headless shell, take screenshots, check logs. Update docs.
