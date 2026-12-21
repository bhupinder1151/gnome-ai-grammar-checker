/**
 * Compares the typed text with the correction and turns the result into
 * proofreader's marks. Pure JavaScript, so it can be tested outside the shell.
 */

// Marks sit on the pale sheet (.gnex-sheet in stylesheet.css).
const REMOVED = 'foreground="#b3124c" strikethrough="true" strikethrough_color="#b3124c"';
const ADDED = 'foreground="#1a2354" weight="bold"';

// Comparison runs inside the compositor, so its size is capped.
const MAX_CELLS = 2_000_000;

// Scripts written without spaces are compared per character, others per word.
const TOKEN = /\s+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}\p{M}_]+(?:['’-][\p{L}\p{N}\p{M}_]+)*|[^\s]/gu;

const tokenize = text => text.match(TOKEN) ?? [];

/**
 * @returns {Array|null} `{type:'keep', text}` and `{type:'change', removed, added}`
 *   segments in reading order, or null if the texts are too long to compare.
 */
export function diffTexts(original, corrected) {
    const a = tokenize(original);
    const b = tokenize(corrected);

    let start = 0;
    while (start < a.length && start < b.length && a[start] === b[start])
        start++;
    let endA = a.length, endB = b.length;
    while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
        endA--;
        endB--;
    }

    const n = endA - start, m = endB - start;
    if (n * m > MAX_CELLS)
        return null;

    // Longest common subsequence, measured from the end.
    const width = m + 1;
    const lengths = new Uint32Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
            lengths[i * width + j] = a[start + i] === b[start + j]
                ? lengths[(i + 1) * width + j + 1] + 1
                : Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1]);
        }
    }

    const segments = [];
    const keep = text => {
        const last = segments.at(-1);
        if (last?.type === 'keep')
            last.text += text;
        else if (text)
            segments.push({ type: 'keep', text });
    };
    const change = (removed, added) => {
        let last = segments.at(-1);
        // Neighbouring changed words read better as one change.
        const before = segments.at(-2);
        if (last?.type === 'keep' && before?.type === 'change' && /^[^\S\n]+$/.test(last.text)) {
            before.removed += last.text;
            before.added += last.text;
            segments.pop();
            last = before;
        }
        if (last?.type === 'change') {
            last.removed += removed;
            last.added += added;
        } else {
            segments.push({ type: 'change', removed, added });
        }
    };

    keep(a.slice(0, start).join(''));
    let i = 0, j = 0;
    while (i < n || j < m) {
        if (i < n && j < m && a[start + i] === b[start + j]) {
            keep(a[start + i]);
            i++;
            j++;
        } else if (j >= m || (i < n && lengths[(i + 1) * width + j] >= lengths[i * width + j + 1])) {
            change(a[start + i++], '');
        } else {
            change('', b[start + j++]);
        }
    }
    keep(a.slice(endA).join(''));
    return segments;
}

/** Number of visible changes; spacing-only edits do not count. */
export function countChanges(segments) {
    return segments.filter(s => s.type === 'change' && (s.removed.trim() || s.added.trim())).length;
}

export function escapeMarkup(text) {
    return text
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

/** One explained mistake: the old and new words, then the reason below. */
export function mistakeMarkup({ original, fixed, why }) {
    const words = [
        original && `<span ${REMOVED}>${escapeMarkup(original)}</span>`,
        fixed && `<span ${ADDED}>${escapeMarkup(fixed)}</span>`,
    ].filter(Boolean).join(' ');
    return `${words}\n${escapeMarkup(why)}`;
}

export function toPangoMarkup(segments, showMarks) {
    return segments.map(segment => {
        if (segment.type === 'keep')
            return escapeMarkup(segment.text);
        if (!showMarks)
            return escapeMarkup(segment.added);

        const removed = segment.removed.trim().replace(/\s+/g, ' ');
        const added = segment.added.trim();
        if (!removed && !added)
            return segment.added;

        // Keep the spacing of whichever text is on the page.
        const spacing = added ? segment.added : segment.removed;
        const [lead] = spacing.match(/^\s*/);
        const [trail] = spacing.match(/\s*$/);
        const marks = [];
        if (removed)
            marks.push(`<span ${REMOVED}>${escapeMarkup(removed)}</span>`);
        if (added)
            marks.push(`<span ${ADDED}>${escapeMarkup(added)}</span>`);
        return lead + marks.join(' ') + trail;
    }).join('');
}
