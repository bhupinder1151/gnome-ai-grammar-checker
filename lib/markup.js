/**
 * Compares the typed text with the correction and turns the result into
 * proofreader's marks. Pure JavaScript, so it can be tested outside the shell.
 */

// The red in stylesheet.css, which Pango markup cannot use.
export const REMOVED_COLOR = { light: '#b3124c', dark: '#ff9db0' };

const removedSpan = (text, color) =>
    `<span foreground="${color}" strikethrough="true" strikethrough_color="${color}">${escapeMarkup(text)}</span>`;
const addedSpan = text => `<span weight="bold">${escapeMarkup(text)}</span>`;

// Comparison runs inside the compositor, so its work is capped. This is the number
// of removed and added words; the length of the text hardly matters.
const MAX_EDITS = 1000;

// Scripts written without spaces are compared per character, others per word.
const SPACELESS = ['Han', 'Hiragana', 'Katakana', 'Thai', 'Lao', 'Khmer', 'Myanmar']
    .map(script => `\\p{Script=${script}}`).join('');
const LETTER = `(?:(?![${SPACELESS}])[\\p{L}\\p{N}\\p{M}_])`;
const TOKEN = new RegExp(`\\s+|[${SPACELESS}]\\p{M}*|${LETTER}+(?:['’-]${LETTER}+)*|[^\\s]`, 'gu');

const tokenize = text => text.match(TOKEN) ?? [];

/**
 * Myers' algorithm: the fewest removals and additions that turn `a` into `b`.
 * @returns {string[]|null} 'keep', 'remove' and 'add' in order, or null above MAX_EDITS
 */
function editScript(a, b) {
    const n = a.length, m = b.length;
    const limit = Math.min(n + m, MAX_EDITS);
    // furthest[k + offset]: how far into `a` the best path on diagonal k (x - y) gets.
    const offset = limit + 1;
    const furthest = new Int32Array(2 * limit + 3);
    const history = [];

    const cameFromAdding = (reach, center, k, d) =>
        k === -d || (k !== d && reach[center + k - 1] < reach[center + k + 1]);

    for (let d = 0; d <= limit; d++) {
        // Only diagonals -d-1 to d+1 are needed to retrace this step.
        history.push(furthest.slice(offset - d - 1, offset + d + 2));
        for (let k = -d; k <= d; k += 2) {
            let x = cameFromAdding(furthest, offset, k, d)
                ? furthest[offset + k + 1]
                : furthest[offset + k - 1] + 1;
            while (x < n && x - k < m && a[x] === b[x - k])
                x++;
            furthest[offset + k] = x;
            if (x >= n && x - k >= m)
                return retrace(history, cameFromAdding, n, m);
        }
    }
    return null;
}

function retrace(history, cameFromAdding, n, m) {
    const script = [];
    let x = n, y = m;
    for (let d = history.length - 1; d >= 0; d--) {
        const reach = history[d], center = d + 1;
        const k = x - y;
        const adding = cameFromAdding(reach, center, k, d);
        const previousK = adding ? k + 1 : k - 1;
        const previousX = d === 0 ? 0 : reach[center + previousK];
        const previousY = d === 0 ? 0 : previousX - previousK;
        while (x > previousX && y > previousY) {
            script.push('keep');
            x--;
            y--;
        }
        if (d > 0)
            script.push(adding ? 'add' : 'remove');
        x = previousX;
        y = previousY;
    }
    return script.reverse();
}

/**
 * @returns {Array|null} `{type:'keep', text}` and `{type:'change', removed, added}`
 *   segments in reading order, or null if the texts are too long to compare.
 */
export function diffTexts(original, corrected) {
    const a = tokenize(original);
    const b = tokenize(corrected);

    const script = editScript(a, b);
    if (!script)
        return null;

    const segments = [];
    const keep = text => {
        const last = segments.at(-1);
        if (last?.type === 'keep')
            last.text += text;
        else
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

    let i = 0, j = 0;
    for (const step of script) {
        if (step === 'keep') {
            keep(a[i++]);
            j++;
        } else if (step === 'remove') {
            change(a[i++], '');
        } else {
            change('', b[j++]);
        }
    }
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
export function mistakeMarkup({ original, fixed, why }, removedColor = REMOVED_COLOR.light) {
    const words = [
        original && removedSpan(original, removedColor),
        fixed && addedSpan(fixed),
    ].filter(Boolean).join(' ');
    return `${words}\n${escapeMarkup(why)}`;
}

export function toPangoMarkup(segments, showMarks, removedColor = REMOVED_COLOR.light) {
    return segments.map(segment => {
        if (segment.type === 'keep')
            return escapeMarkup(segment.text);
        if (!showMarks)
            return escapeMarkup(segment.added);

        const removed = segment.removed.trim().replace(/\s+/g, ' ');
        const added = segment.added.trim();
        if (!removed && !added)
            return segment.added;

        const oldWords = removed && removedSpan(removed, removedColor);
        const newWords = added && addedSpan(added);
        // Keep the spacing of whichever text is on the page.
        const [lead] = (added ? segment.added : segment.removed).match(/^\s*/);
        const [trail] = (added ? segment.added : segment.removed).match(/\s*$/);
        if (!removed || !added)
            return lead + oldWords + newWords + trail;

        // Punctuation joins the word before it, so 'office and' -> 'office, but'
        // needs its space before the old word, and 'yes, my' -> 'yes but my' after it.
        const removedLead = /^\s/.test(segment.removed);
        if (removedLead && !lead)
            return ` ${oldWords}${newWords}${trail}`;
        if (!removedLead && lead)
            return oldWords + lead + newWords + trail;
        return `${lead}${oldWords} ${newWords}${trail}`;
    }).join('');
}
