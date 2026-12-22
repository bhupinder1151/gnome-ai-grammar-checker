// Run: gjs -m tests/prompt.test.js
import System from 'system';
import { buildPrompt, parseReply } from '../lib/prompt.js';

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
function check(value, what) {
    if (!value)
        throw new Error(what);
}

const full = {
    corrected: 'It works.',
    mistakes: [{ original: 'It work', fixed: 'It works', why: 'Add -s.' }],
    alternatives: ['It is working.', 'It works.', 'Works.', 'Fine.'],
    tip: 'Add -s after he, she and it.',
};
test('reads a full reply', () => {
    const { correctedText, notes } = parseReply(JSON.stringify(full));
    check(correctedText === 'It works.', 'text');
    check(notes.mistakes[0].why === 'Add -s.', 'why');
    check(notes.alternatives.join() === 'It is working.,Works.', 'drops the repeated text, keeps two');
});
test('reads JSON inside a code block', () => {
    check(parseReply(`Here it is:\n\`\`\`json\n${JSON.stringify(full)}\n\`\`\``).correctedText === 'It works.', 'text');
});
test('survives missing and wrong parts', () => {
    const { notes } = parseReply('{"corrected":"Hi","mistakes":[null,"x",{"why":5}],"alternatives":"no"}');
    check(notes.mistakes.length === 0 && notes.alternatives.length === 0 && notes.tip === '', JSON.stringify(notes));
});
test('reads real line breaks and tabs inside strings', () => {
    const raw = '{\n  "corrected": "Hi team,\n\n\tIt\\"s \\\\ done.",\n  "tip": "One\r\ntwo"\n}';
    const { correctedText, notes } = parseReply(raw);
    check(correctedText === 'Hi team,\n\n\tIt"s \\ done.', JSON.stringify(correctedText));
    check(notes.tip === 'One\r\ntwo', JSON.stringify(notes.tip));
});
test('finds the answer among other text', () => {
    const answer = JSON.stringify(full);
    for (const raw of [
        `The text {name} looks fine: ${answer}`,
        `${answer}\nI kept {name} as it is.`,
        `<think>Maybe {"corrected": "It is work."}? No.</think>${answer}`,
        `${'{x} '.repeat(60)}${answer}${' {x}'.repeat(60)}`,
        `${answer} Note: {"corrected" is the key}`,
        `An open { brace. ${answer}`,
        `{"corrected": "draft"} Better: ${answer}`,
        `{"corrected": "broken",} Again: ${answer}`,
        `I try {"corrected": "draft"}</think> ${answer}`,
    ])
        check(parseReply(raw).correctedText === 'It works.', raw);
    const code = JSON.stringify({ corrected: 'Use {"corrected": "x"} and } here.' });
    check(parseReply(code).correctedText === 'Use {"corrected": "x"} and } here.', 'braces in the text');
});
test('unreadable replies give a clear error', () => {
    for (const raw of ['', 'Sure!', '{"corrected":""}', '{"corrected":']) {
        let message = '';
        try {
            parseReply(raw);
        } catch (e) {
            message = e.message;
        }
        check(message.includes('could not be read'), `${raw}: ${message}`);
    }
});
test('gives up quickly on garbage', () => {
    for (const raw of ['{'.repeat(40000), '{"'.repeat(20000), '{"a":"b"'.repeat(6000)]) {
        // The best of three, because other programs can slow one down.
        const times = [1, 2, 3].map(() => {
            const start = Date.now();
            try {
                parseReply(raw);
            } catch {
                // Expected.
            }
            return Date.now() - start;
        });
        check(Math.min(...times) < 300, `${times} ms`);
    }
});
test('leaves out notes that say nothing', () => {
    const why = 'Because.';
    const { notes } = parseReply(JSON.stringify({ corrected: 'x', mistakes: [
        { original: 'a', fixed: 'a', why }, { original: 'a', fixed: 'b', why: '' }, { original: 'a', fixed: 'b', why }] }));
    check(notes.mistakes.length === 1, JSON.stringify(notes.mistakes));
});
test('ignores other objects after the answer', () => {
    check(parseReply(`${JSON.stringify(full)} {"done": 1}`).correctedText === 'It works.', 'text');
});
test('never takes a draft for the answer', () => {
    const draft = '{"corrected": "draft"}';
    const template = 'I used the form {"corrected": "the complete corrected text"}';
    check(parseReply(`${JSON.stringify(full)} ${template}`).correctedText === 'It works.', 'template');
    check(parseReply('{"corrected": "a <think>b</think> c"}').correctedText === 'a <think>b</think> c', 'think in the text');
    for (const raw of [
        `<think>${draft}</think> {"corrected": "final",}`,
        `${draft} {"corrected": "final",}`,
        `${draft} {"corrected": "fin`,
        `I try ${draft}</think> Sorry`,
        `<think>${draft} hmm`,
        `<thinking>${draft}</thinking> Sorry`,
        `${draft} {"mistakes": [], "corrected": "final",}`,
        `${draft} {'corrected': 'final'}`,
        '{"corrected": "It works.", "mistakes": [{"original": "a", "corrected": "draft", "why": "c"}],}',
        '{"corrected": "It works.", "mistakes": [{"original": "a", "corrected": "draft", "why": "c"}',
        `<think>${draft}</think> Sorry, I cannot do that.`,
    ]) {
        let text = null;
        try {
            text = parseReply(raw).correctedText;
        } catch {
            // Better than showing a draft.
        }
        check(text !== 'draft', raw);
    }
});
test('prompt follows the settings', () => {
    check(buildPrompt().includes('Semi-formal') && buildPrompt().includes('"mistakes"'), 'default');
    const plain = buildPrompt({ style: 'original', explain: false });
    check(plain.includes("writer's own tone") && !plain.includes('"mistakes"'), 'plain');
});

if (failed)
    System.exit(1);
