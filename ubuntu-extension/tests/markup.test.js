// Run: gjs -m tests/markup.test.js
import Pango from 'gi://Pango';
import System from 'system';
import { diffTexts, countChanges, toPangoMarkup, mistakeMarkup, escapeMarkup } from '../lib/markup.js';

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
test('segments rebuild random texts', () => {
    let seed = 7;
    const random = n => (seed = seed * 48271 % 2147483647) % n;
    const text = () => Array.from({ length: random(12) }, () => ['a', 'b', 'c', 'd.', 'e\n'][random(5)]).join(' ');
    for (let i = 0; i < 2000; i++) {
        const a = text(), b = text();
        const s = diffTexts(a, b);
        equal([rebuild(s, 'removed'), rebuild(s, 'added')], [a, b]);
    }
});
test('does not split words with vowel signs', () => {
    equal(diffTexts('मैं घर जाता है', 'मैं घर जाता हूँ')[1], { type: 'change', removed: 'है', added: 'हूँ' });
});
test('marks single characters in scripts without spaces', () => {
    const changes = (a, b) => diffTexts(a, b).filter(s => s.type === 'change').map(s => [s.removed, s.added]);
    equal(changes('iPhoneを買いましたです', 'iPhoneを買いました'), [['です', '']]);
    equal(changes('3時に行くます', '3時に行きます'), [['く', 'き']]);
    equal(changes('ฉันไปโรงเรียนทุกวน', 'ฉันไปโรงเรียนทุกวัน'), [['ว', 'วั']]);
});
test('counts words that were only added or only removed', () => {
    equal(countChanges(diffTexts('I go to to school', 'I go to school')), 1);
    equal(countChanges(diffTexts('I go school', 'I go to school')), 1);
    equal(countChanges(diffTexts('I  go', 'I go')), 0);
});
test('does not strike or bold the spaces around words', () => {
    for (const [a, b] of [['I go to to school', 'I go to school'], ['I go school', 'I go to school'], ['a b', 'a new long b']])
        equal(/<span[^>]*>\s|\s<\/span>/.test(toPangoMarkup(diffTexts(a, b), true)), false);
});
test('puts spaces where they belong', () => {
    const plain = (a, b) => toPangoMarkup(diffTexts(a, b), true).replace(/<span[^>]*line-through[^>]*>|<span[^>]*strikethrough[^>]*>/g, '[').replace(/<span[^>]*>/g, '*').replace(/<\/span>/g, '|');
    equal(plain('the office and my', 'the office, but my'), 'the office [and|*, but| my');
    equal(plain('yes, my', 'yes but my'), 'yes[,| *but| my');
    equal(plain('I go home', 'I went home'), 'I [go| *went| home');
    equal(plain('one\n\ntwo x', 'one\n\nten x'), 'one\n\n[two| *ten| x');
});
test('marks a few changes in a very long text', () => {
    const words = Array.from({ length: 4000 }, (_, i) => `word${i}`);
    const changed = words.map((word, i) => i % 200 === 5 ? 'new' : word);
    const segments = diffTexts(words.join(' '), changed.join(' '));
    equal(segments && countChanges(segments), 20);
});
test('stays quick when everything differs', () => {
    const words = p => Array.from({ length: 1400 }, (_, i) => p + i).join(' ');
    // The best of three, because other programs can slow one down.
    const times = [1, 2, 3].map(() => {
        const start = Date.now();
        diffTexts(words('a'), words('b'));
        return Date.now() - start;
    });
    if (Math.min(...times) > 250)
        throw new Error(`${times} ms`);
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

test('any text gives valid markup', () => {
    let seed = 11;
    const random = n => (seed = seed * 48271 % 2147483647) % n;
    const pieces = ['<b>', '&amp;', '&', '"', "'", '\u0000', '\u001b', '\ufffe', '\uffff', '\ud83d', '\udc00', '👩‍👩‍👧', '\u200f',
        'مرحبا', 'है', '你', '\n', '\r', '\t', '\u0085', '\u2028', ' ', 'word', '</span>', '%s', '\\'];
    const text = () => Array.from({ length: random(8) }, () => pieces[random(pieces.length)]).join('');
    for (let i = 0; i < 5000; i++) {
        const [a, b, c] = [text(), text(), text()];
        for (const markup of [toPangoMarkup(diffTexts(a, b), true), toPangoMarkup(diffTexts(a, b), false),
            escapeMarkup(a), mistakeMarkup({ original: a, fixed: b, why: c })]) {
            try {
                Pango.parse_markup(markup, -1, '');
            } catch (e) {
                throw new Error(`${e.message} in ${JSON.stringify(markup)}`);
            }
        }
    }
});

if (failed)
    System.exit(1);
