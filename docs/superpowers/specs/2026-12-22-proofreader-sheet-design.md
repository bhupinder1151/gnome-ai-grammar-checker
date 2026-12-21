# Popup redesign: the proofreader's sheet

**Why:** the popup looks like stock GNOME and splits one result over three boxes, so the user has to match changes to text by eye.

**Goal:** one sheet where the correction replaces the typed text, with the changes marked in place.

## Approaches
1. Recolour only: cheap, but keeps the three boxes.
2. **One marked-up sheet (chosen):** original look, and shows changes where they happen. Needs a text comparison.
3. Side-by-side before/after: familiar, but too cramped in a popup.

## Design
- Navy popup, pale blue sheet. Struck words raspberry, inserted words navy. Green only for the "done" tick.
- Sheet has two states: writing (entry) and result (marked text).
- Result bar: tick and change count, Hide/Show marks, Edit, Copy. Copy is the main button and always copies clean text. Edit restores what was typed.
- Marks come from a word comparison of the typed and corrected text, so every change has a place and no leftover list is needed. Very long texts show the clean correction without marks.
- History: grouped by date, showing corrected text. Clicking an entry opens it on the sheet with marks. Copy, delete and clear all stay.
- System font; writing larger than controls.

## Constraints
- GNOME 45/46 St widgets. No new dependencies, network calls or prompt changes.
- User text must be escaped before it is used as Pango markup.
- Unchanged: shortcut, Ctrl+Enter, icon, settings window, AI provider.
- Placement logic lives in `lib/` with no St imports, so it can be tested with plain gjs.
