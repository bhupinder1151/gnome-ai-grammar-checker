// Run: gjs -m tests/markup.test.js
import System from 'system';
import { diffTexts, countChanges, toPangoMarkup, escapeMarkup } from '../lib/markup.js';

let failed = 0;
function test(name, fn) {
    try {
        fn();
        print(`ok   ${name}`);
    } catch (e) {
        failed++;
        print(`FAIL ${name}: ${e.message}`);
    }
}
function equal(actual, expected) {
    const a = JSON.stringify(actual), b = JSON.stringify(expected);
    if (a !== b)
        throw new Error(`\n  got      ${a}\n  expected ${b}`);
}
const rebuild = (segs, key) => segs.map(s => s.type === 'keep' ? s.text : s[key]).join('');

test('marks a replaced word in place', () => {
    equal(diffTexts('She dont know.', "She doesn't know."), [
        { type: 'keep', text: 'She ' },
        { type: 'change', removed: 'dont', added: "doesn't" },
        { type: 'keep', text: ' know.' },
    ]);
});
test('joins neighbouring changed words into one change', () => {
    const s = diffTexts('we was going', 'they were going');
    equal(s[0], { type: 'change', removed: 'we was', added: 'they were' });
    equal(countChanges(s), 1);
});
test('identical text has no changes', () => {
    equal(countChanges(diffTexts('All fine.', 'All fine.')), 0);
});
test('spacing alone is not counted', () => {
    equal(countChanges(diffTexts('a  b', 'a b')), 0);
});
test('segments rebuild both texts', () => {
    for (const [a, b] of [
        ['i has  two cat\n\nand dog', 'I have two cats\n\nand a dog.'],
        ['', 'new'], ['old', ''], ['alot of', 'a lot of'],
        ['one two three', 'four five six'],
    ]) {
        const s = diffTexts(a, b);
        equal(rebuild(s, 'removed'), a);
        equal(rebuild(s, 'added'), b);
    }
});
test('does not split words with vowel signs', () => {
    equal(diffTexts('मैं घर जाता है', 'मैं घर जाता हूँ')[1], { type: 'change', removed: 'है', added: 'हूँ' });
});
test('gives up on very long rewrites', () => {
    const words = p => Array.from({ length: 5000 }, (_, i) => p + i).join(' ');
    equal(diffTexts(words('a'), words('b')), null);
});
test('escapes markup and strips control characters', () => {
    equal(escapeMarkup('a < b & <b>\u0001'), 'a &lt; b &amp; &lt;b&gt;');
});
test('marks show old and new; clean view shows only new', () => {
    const s = diffTexts('a <x> dont', "a <x> doesn't");
    const marked = toPangoMarkup(s, true);
    if (!/<span[^>]*strikethrough="true"[^>]*>dont<\/span> <span[^>]*>doesn't<\/span>/.test(marked))
        throw new Error(marked);
    equal(toPangoMarkup(s, false), "a &lt;x&gt; doesn't");
});

if (failed)
    System.exit(1);
