"""End-to-end tests: every test drives the installed extension in a real GNOME Shell."""
import base64, glob, hashlib, json, os, re, shutil, stat, subprocess, sys, threading, time, unittest, urllib.error, urllib.parse, urllib.request, zipfile
from random import Random
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(__file__))
from shell import EXT_DIR, HISTORY, HOME, OUTPUT, SCHEMA, UUID, Shell, wait

NOT_SOURCE = shutil.ignore_patterns('output*', '*.zip', '.git', 'temp*')
shell = None
TYPED = 'I have did the changes but it dont <work> & fail.'
REPLY = {
    'corrected': 'I made the changes, but it doesn\'t <work> & fails.',
    'mistakes': [{'original': 'have did', 'fixed': 'made', 'why': 'Use the simple past for a finished action.'},
                 {'original': 'dont', 'fixed': "doesn't", 'why': 'Use "doesn\'t" with "it".'}],
    'alternatives': ['I made the changes, but it still fails with <work> & I am not sure why, so could you take a look?'],
    'tip': 'After "have", use the past participle: "have done".',
}


class FakeAI(BaseHTTPRequestHandler):
    """Stands in for all AI services."""
    requests, script, delay = [], [], 0

    def answer(self):
        size = int(self.headers.get('Content-Length', 0))
        body = json.loads(self.rfile.read(size)) if size else None
        FakeAI.requests.append((self.path, dict(self.headers), body))
        time.sleep(FakeAI.delay)
        if FakeAI.script:
            status, reply = FakeAI.script.pop(0)
        elif 'generateContent' in self.path:
            status, reply = 200, {'candidates': [{'content': {'parts': [{'text': json.dumps(REPLY)}]}}]}
        elif self.path == '/messages':
            status, reply = 200, {'model': 'claude-test', 'stop_reason': 'end_turn', 'content': [{'type': 'thinking', 'thinking': 'x'}, {'type': 'text', 'text': json.dumps(REPLY)}]}
        else:
            status, reply = 200, {'model': 'test/model:free', 'choices': [{'message': {'content': json.dumps(REPLY)}}]}
        data = b'\n\n' + json.dumps(reply).encode()
        self.send_response(status)
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except OSError:
            pass  # cancelled

    do_GET = do_POST = answer

    def log_message(self, *args):
        pass


def setUpModule():
    global shell, server
    server = ThreadingHTTPServer(('127.0.0.1', 0), FakeAI)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    shell = Shell()


def tearDownModule():
    shell.stop()


class Base(unittest.TestCase):
    fake = True
    expect_errors = False
    service = 'gemini'

    def setUp(self):
        FakeAI.requests, FakeAI.script, FakeAI.delay = [], [], 0
        self.log_start = shell.log_position()
        if shell.js('!!T.ext?._indicator'):
            shell.disable()
        if os.path.exists(HISTORY):
            os.remove(HISTORY)
        shell.reset_settings()
        shell.js('if (T.ext) T.ext._sheetState = null; 0')
        shell.enable()
        if self.fake:
            shell.js(f'for (const p of T.ext._grammarService._providerFactory.providers)'
                     f' p.baseUrl = "http://127.0.0.1:{server.server_port}"; 0')
        shell.setting('active-provider', self.service)
        self.save_key('gemini', 'gemini-key')
        self.save_key('openrouter', 'router-key')

    def tearDown(self):
        failed = any(t is self for t, _ in self._outcome.result.failures + self._outcome.result.errors)
        if failed:
            shell.screenshot(f'FAILED-{self.id().split(".", 1)[1]}')
        shell.js('T.ext?._indicator?.menu.close(); 0')
        if not failed and not self.expect_errors:
            errors = shell.errors_since(self.log_start)
            self.assertFalse(errors, 'the extension logged errors:\n' + '\n'.join(errors[:3]))

    # Helpers -------------------------------------------------------------
    def save_key(self, provider, key):
        shell.js_async(f'T.ext._grammarService._secretService.saveApiKey("{provider}", {json.dumps(key)})')

    def view(self, code):
        return shell.js(f'(v => {code})(T.ext._assistantView)')

    def open(self, text=None):
        shell.js('T.ext._indicator.menu.open(); 0')
        if text is not None:
            self.view(f'(v._entry.set_text({json.dumps(text)}), 0)')
        time.sleep(0.4)  # opening animation

    def correct(self, text=TYPED, timeout=6):
        self.open(text)
        self.view('(v._submit(), 0)')
        wait(lambda: self.view('v._cancellable === null'), 'an answer', timeout)
        time.sleep(0.3)

    def status(self):
        return self.view('v._status.text')

    def history(self):
        with open(HISTORY) as f:
            return json.load(f)

    def assert_not_cut_off(self):
        bad = self.view('[v._resultLabel, ...v._wrapped].map(l => l.clutter_text).filter(t => t.height + 1 < '
                        't.get_preferred_height(t.get_allocation_box().get_width())[1]).map(t => t.text)')
        self.assertEqual(bad, [])


class Popup(Base):
    def test_shows_marks_and_explanations(self):
        self.correct()
        shell.screenshot('result')
        self.assertEqual(self.status(), '4 changes')
        self.assertIn('dont doesn\'t <work>', self.view('v._resultLabel.text'))
        notes = self.view('v._wrapped.map(l => l.text)')
        self.assertIn('Use the simple past for a finished action.', notes[0])
        self.assertEqual(len(notes), 4)
        self.assert_not_cut_off()
        self.view('((a => a.value = a.upper)(v._sheet.get_vadjustment()), 0)')
        shell.screenshot('result-scrolled')

    def test_copy_gives_clean_text(self):
        self.correct()
        self.view('(v._copyBtn.emit("clicked", 0), 0)')
        self.assertEqual(shell.js_async('T.clip()'), REPLY['corrected'])
        self.view('(v._notes.get_children().find(c => c.style_class === "gnex-alternative").get_last_child().emit("clicked", 0), 0)')
        self.assertEqual(shell.js_async('T.clip()'), REPLY['alternatives'][0])
        self.assertEqual(self.view('v._copyBtn.label'), 'Copy')

    def test_hide_marks_and_edit(self):
        self.correct()
        self.view('(v._onToggleMarks(), 0)')
        self.assertEqual(self.view('v._resultLabel.text'), REPLY['corrected'])
        self.view('(v._onEdit(), 0)')
        self.assertEqual(self.view('v._entry.get_text()'), TYPED)
        self.assertFalse(self.view('v._notes.visible'))

    def test_ctrl_enter(self):
        self.open('i goes')
        shell.js('T.press([T.Clutter.KEY_Control_L, T.Clutter.KEY_Return]); 0')
        wait(lambda: self.view('v._result !== null'), 'a result')

    def test_shortcut_opens_and_closes(self):
        for expected in (True, False, True):
            shell.js('T.press([T.Clutter.KEY_Super_L, T.Clutter.KEY_Alt_L, T.Clutter.KEY_g]); 0')
            wait(lambda: shell.js('T.ext._indicator.menu.isOpen') == expected, f'the popup to be open: {expected}', 3)
            time.sleep(0.3)

    def test_changed_shortcut_works_at_once(self):
        shell.setting('shortcut-toggle', "['<Control><Alt>j']")
        shell.js('T.press([T.Clutter.KEY_Super_L, T.Clutter.KEY_Alt_L, T.Clutter.KEY_g]); 0')
        time.sleep(0.3)
        self.assertFalse(shell.js('T.ext._indicator.menu.isOpen'), 'the old shortcut still works')
        shell.js('T.press([T.Clutter.KEY_Control_L, T.Clutter.KEY_Alt_L, T.Clutter.KEY_j]); 0')
        wait(lambda: shell.js('T.ext._indicator.menu.isOpen'), 'the popup to open', 3)

    def test_answer_while_closed_is_not_cut_off(self):
        FakeAI.delay = 0.6
        self.open(TYPED)
        self.view('(v._submit(), 0)')
        shell.js('T.ext._indicator.menu.close(); 0')
        wait(lambda: self.view('v._result !== null'), 'a result')
        self.assertFalse(shell.js('!!global.stage.key_focus && T.ext._assistantView.actor.contains(global.stage.key_focus)'),
                         'the closed popup took the keyboard')
        self.open()
        self.assert_not_cut_off()

    def test_answer_does_not_take_focus_from_history(self):
        FakeAI.delay = 0.6
        self.open(TYPED)
        self.view('(v._submit(), 0)')
        shell.js('T.ext._switchTab("history"); T.ext._tabButtons.history.grab_key_focus(); 0')
        wait(lambda: self.view('v._result !== null'), 'a result')
        self.assertTrue(shell.js('global.stage.key_focus === T.ext._tabButtons.history'))

    def test_sheet_shows_focus(self):
        self.open()
        focused = 'v._sheet.has_style_class_name("gnex-sheet-focused")'
        self.assertTrue(self.view(focused))
        shell.js('T.ext._tabButtons.history.grab_key_focus(); 0')
        self.assertFalse(self.view(focused))

    def test_cancel(self):
        FakeAI.delay = 1.5
        self.open(TYPED)
        self.view('(v._submit(), 0)')
        time.sleep(0.2)
        self.assertEqual(self.status(), 'Asking Google Gemini…')
        self.assertEqual(self.view('v._clearBtn.label'), 'Cancel')
        shell.screenshot('waiting')
        self.view('(v._onClear(), 0)')
        self.assertEqual(self.view('v._clearBtn.label'), 'Clear')
        time.sleep(1.8)
        self.assertFalse(self.view('v._result !== null'))
        self.assertEqual(self.view('v._entry.get_text()'), TYPED)
        self.assertFalse(os.path.exists(HISTORY), 'a cancelled correction was saved')



class Robustness(Base):
    def test_disable_while_waiting(self):
        FakeAI.delay = 0.5
        self.open(TYPED)
        self.view('(v._submit(), 0)')
        time.sleep(0.1)
        shell.disable()
        time.sleep(0.8)

    def test_disable_while_history_loads(self):
        self.correct()
        shell.js('T.ext._switchTab("history"); 0')
        shell.js(f'T.ext._switchTab("history"); T.Main.extensionManager.disableExtension("{UUID}"); 0')
        time.sleep(0.4)

    def test_focused_copy_button_scrolls_into_view(self):
        many = [{'original': f'a{i}', 'fixed': f'b{i}', 'why': 'Because.'} for i in range(15)]
        FakeAI.script = [(200, {'candidates': [{'content': {'parts': [{'text': json.dumps({**REPLY, 'mistakes': many})}]}}]})]
        self.correct()
        self.view('(v._notes.get_children().find(c => c.style_class === "gnex-alternative").get_last_child().grab_key_focus(), 0)')
        time.sleep(0.4)
        self.assertGreater(self.view('v._sheet.get_vadjustment().value'), 100)

    def test_large_text_fits_the_screen(self):
        interface = 'org.gnome.desktop.interface'
        shell.gsettings(interface, 'text-scaling-factor', '1.5')
        self.addCleanup(shell.gsettings, interface, 'text-scaling-factor', '1.0')
        time.sleep(0.5)
        self.correct()
        shell.screenshot('large-text')
        box = shell.js('(() => { const a = T.ext._indicator.menu.actor; const [x, y] = a.get_transformed_position(); '
                       'const m = T.Main.layoutManager.primaryMonitor; return [x, y, x + a.width - m.width, y + a.height - m.height, m.width, m.height]; })()')
        self.assertTrue(box[0] >= 0 and box[1] >= 0 and box[2] <= 0 and box[3] <= 0, box)
        self.assert_not_cut_off()

    def test_unusual_texts(self):
        for text in ('👩‍👩‍👧 emoji 🎉 &amp; <b>', 'مرحبا بالعالم، كيف حالك؟', 'मैं घर जाता हूँ।', '你好世界。', 'a\u0001b \ufffe c', 'x' * 3000):
            FakeAI.script = [(200, {'candidates': [{'content': {'parts': [{'text': json.dumps(
                {**REPLY, 'corrected': text + ' end', 'tip': text})}]}}]})]
            self.correct(text)
            self.assertIn('change', self.status())
            shown = self.view('v._resultLabel.text')
            self.assertTrue(shown.strip().endswith('end'), shown[-80:])
            self.assert_not_cut_off()
            self.view('(v._onClear(), 0)')

    def test_stays_quick_with_large_texts(self):
        words = ' '.join(f'word{i}' for i in range(700))
        took = shell.js(f'(() => {{ const t = Date.now(); T.ext._assistantView.showEntry({{originalText: {json.dumps(words)},'
                        f' correctedText: {json.dumps(words.replace("word", "Word"))}}}); return Date.now() - t; }})()')
        self.assertLess(took, 150)

    def test_text_survives_screen_lock(self):
        # GNOME disables extensions while the screen is locked.
        self.open('An unfinished message')
        shell.disable()
        shell.enable()
        self.assertEqual(self.view('v._entry.get_text()'), 'An unfinished message')
        self.assertEqual(self.status(), '21 characters')

    def test_result_survives_screen_lock(self):
        self.correct()
        shell.disable()
        shell.enable()
        self.open()
        self.assertEqual(self.status(), '4 changes')
        self.assertEqual(len(self.view('v._wrapped.map(l => l.text)')), 4)
        self.assert_not_cut_off()

    def test_nothing_is_left_after_many_restarts(self):
        def count():
            shell.js('imports.system.gc(); 0')
            return shell.js('(() => { let n = 0; const walk = a => { n++; a.get_children().forEach(walk); };'
                            # GNOME fills its app grid some time after it starts.
                            ' walk(global.stage); n -= (() => { const all = n; n = 0; walk(T.Main.layoutManager.overviewGroup); const grid = n; n = all; return grid; })(); return n; })()')

        def cycle(times):
            for _ in range(times):
                shell.js(f'T.Main.extensionManager.disableExtension("{UUID}"); 0')
                wait(lambda: not shell.js('!!T.ext?._indicator'), 'disabled')
                shell.js(f'T.Main.extensionManager.enableExtension("{UUID}"); 0')
                wait(lambda: shell.js('!!T.ext?._indicator'), 'enabled')
        cycle(2)
        before = count()
        cycle(15)
        self.assertEqual(count(), before)

    def test_every_control_has_a_name(self):
        """Screen readers say the name of the focused control."""
        self.correct()
        shell.js('T.ext._switchTab("history"); 0')
        time.sleep(0.4)
        names = shell.js('''(() => {
            const found = [];
            const walk = a => { if (a.can_focus) found.push(a.accessible_name || a.label || ''); a.get_children().forEach(walk); };
            walk(T.ext._indicator.menu.box);
            return found;
        })()''')
        self.assertNotIn('', names)
        self.assertIn('Text to correct', names)
        self.assertIn("Delete: I made the changes, but it doesn't <work> & fails.", names)

    def test_long_text(self):
        text = 'The quick brown fox jump over the lazy dog. ' * 60
        self.open(text)
        self.assertGreater(self.view('v._sheet.height'), 350)
        shell.screenshot('long')
        # The sheet follows the cursor.
        self.assertGreater(self.view('v._sheet.get_vadjustment().value'), 0)
        self.view('(v._entry.clutter_text.set_cursor_position(0), 0)')
        self.assertLess(self.view('v._sheet.get_vadjustment().value'), 5)


class WithoutKey(Base):
    def setUp(self):
        super().setUp()
        for provider in ('gemini', 'openrouter'):
            shell.js_async(f'T.ext._grammarService._secretService.clearApiKey("{provider}")')

    def setup(self, code):
        return shell.js(f'(v => {code})(T.ext._setupView)')


class FirstUse(WithoutKey):
    def test_setup_leads_to_the_first_correction(self):
        self.open()
        wait(lambda: self.setup('v.actor.mapped'), 'the setup')
        shell.screenshot('setup')
        self.assertFalse(self.view('v.actor.visible'))
        self.assertTrue(shell.js('T.ext._setupView.actor.contains(global.stage.key_focus)'))
        FakeAI.script = [(400, {'error': {'code': 400, 'message': 'API key not valid.'}})]
        self.setup('(v._entry.set_text(" wrong "), v._saveBtn.emit("clicked", 0), 0)')
        wait(lambda: 'did not accept' in self.setup('v._status.text'), 'the error')
        self.assertIsNone(shell.js_async('T.ext._grammarService._secretService.getApiKey("gemini")'))
        self.setup('(v._entry.set_text(" my-key "), v._saveBtn.emit("clicked", 0), 0)')
        wait(lambda: self.view('v.actor.mapped'), 'the sheet')
        self.assertEqual(shell.js_async('T.ext._grammarService._secretService.getApiKey("gemini")'), 'my-key')
        self.assertEqual(self.setup('v._entry.text'), '')
        self.correct()
        self.assertEqual(self.status(), '4 changes')

    def test_setup_follows_the_chosen_service(self):
        shell.setting('active-provider', 'openrouter')
        self.open()
        wait(lambda: self.setup('v.actor.mapped'), 'the setup')
        self.assertIn('OpenRouter', self.setup('v._title.text'))
        shell.js('T.ext._indicator.menu.close(); 0')
        self.save_key('openrouter', 'k')
        self.open()
        wait(lambda: self.view('v.actor.mapped'), 'the sheet')
        self.assertFalse(self.setup('v.actor.visible'))

    def test_history_works_without_a_key(self):
        self.open()
        wait(lambda: self.setup('v.actor.mapped'), 'the setup')
        shell.js('T.ext._switchTab("history"); 0')
        self.assertFalse(self.setup('v.actor.visible'))
        self.assertTrue(shell.js('T.ext._historyView.actor.visible'))

    def test_busy_service_does_not_stop_the_setup(self):
        self.open()
        wait(lambda: self.setup('v.actor.mapped'), 'the setup')
        FakeAI.script = [(429, {})]
        self.setup('(v._entry.set_text("k"), v._saveBtn.emit("clicked", 0), 0)')
        wait(lambda: self.view('v.actor.mapped'), 'the sheet')

    def test_empty_key(self):
        self.open()
        wait(lambda: self.setup('v.actor.mapped'), 'the setup')
        self.setup('(v._saveBtn.emit("clicked", 0), 0)')
        self.assertEqual(self.setup('v._status.text'), 'Paste your key first.')
        self.assertEqual(FakeAI.requests, [])

    def test_closing_while_the_key_is_checked(self):
        FakeAI.delay = 0.5
        self.open()
        wait(lambda: self.setup('v.actor.mapped'), 'the setup')
        self.setup('(v._entry.set_text("k"), v._saveBtn.emit("clicked", 0), 0)')
        shell.disable()
        time.sleep(0.8)


class SignIn(WithoutKey):
    """Signing in to OpenRouter, the default service, with a browser."""
    service = 'openrouter'

    def setUp(self):
        super().setUp()
        self.open()
        wait(lambda: self.setup('v.actor.mapped'), 'the setup')
        shell.js('T.urls = []; T.ext._setupView._onOpenUrl = u => T.urls.push(u); 0')

    def start(self):
        count = shell.js('T.urls.length')
        self.setup('(v._getBtn.emit("clicked", 0), 0)')
        wait(lambda: shell.js('T.urls.length') > count, 'the browser to open')
        url = urllib.parse.urlparse(shell.js('T.urls.at(-1)'))
        self.assertEqual((url.scheme, url.netloc, url.path), ('https', 'openrouter.ai', '/auth'))
        return {k: v[0] for k, v in urllib.parse.parse_qs(url.query).items()}

    def visit(self, url, **query):
        """What the browser does after the user has answered. Returns the page."""
        try:
            with urllib.request.urlopen(f'{url}?{urllib.parse.urlencode(query)}', timeout=5) as reply:
                return reply.status, reply.read().decode()
        except urllib.error.HTTPError as error:
            return error.code, error.read().decode()

    def key(self):
        return shell.js_async('T.ext._grammarService._secretService.getApiKey("openrouter")')

    def test_sign_in(self):
        shell.screenshot('sign-in')
        ask = self.start()
        self.assertEqual(ask['code_challenge_method'], 'S256')
        self.assertRegex(ask['callback_url'], r'^http://localhost:\d+/callback$')
        FakeAI.script = [(200, {'key': 'signed-in-key'})]
        status, page = self.visit(ask['callback_url'], code='the-code', state=ask['state'])
        self.assertEqual(status, 200)
        self.assertIn('You are signed in', page)
        path, _, body = FakeAI.requests[-1]
        self.assertEqual((path, body['code'], body['code_challenge_method']), ('/auth/keys', 'the-code', 'S256'))
        digest = hashlib.sha256(body['code_verifier'].encode()).digest()
        self.assertEqual(ask['code_challenge'], base64.urlsafe_b64encode(digest).decode().rstrip('='))
        self.assertGreaterEqual(len(body['code_verifier']), 43)
        wait(lambda: self.key() == 'signed-in-key', 'the key')
        self.open()
        wait(lambda: self.view('v.actor.mapped'), 'the sheet')
        with self.assertRaises(OSError):
            self.visit(ask['callback_url'], code='x', state='x')  # no longer listening

    def test_answers_from_others_are_ignored(self):
        ask = self.start()
        for query in ({'code': 'evil'}, {'code': 'evil', 'state': 'guess'}, {'state': ask['state']}):
            status, _ = self.visit(ask['callback_url'], **query)
            self.assertEqual(status, 400)
        self.assertEqual(self.visit(ask['callback_url'].replace('/callback', '/other'), code='c', state=ask['state'])[0], 404)
        self.assertEqual(FakeAI.requests, [])
        self.assertIsNone(self.key())
        FakeAI.script = [(200, {'key': 'k'})]
        self.assertEqual(self.visit(ask['callback_url'], code='c', state=ask['state'])[0], 200)
        wait(lambda: self.key() == 'k', 'the key')

    def test_refused_code(self):
        ask = self.start()
        FakeAI.script = [(400, {'error': {'code': 400, 'message': 'Invalid code'}})]
        _, page = self.visit(ask['callback_url'], code='old', state=ask['state'])
        self.assertIn('did not work', page)
        wait(lambda: 'Invalid code' in self.setup('v._status.text'), 'the error')
        self.assertIsNone(self.key())

    def test_starting_again(self):
        first, second = self.start(), self.start()
        self.assertNotEqual(first['state'], second['state'])
        self.assertNotEqual(first['code_challenge'], second['code_challenge'])
        with self.assertRaises(OSError):
            self.visit(first['callback_url'], code='c', state=first['state'])
        FakeAI.script = [(200, {'key': 'k2'})]
        self.visit(second['callback_url'], code='c', state=second['state'])
        wait(lambda: self.key() == 'k2', 'the key')

    def test_disabling_stops_listening(self):
        ask = self.start()
        shell.disable()
        with self.assertRaises(OSError):
            self.visit(ask['callback_url'], code='c', state=ask['state'])

    def test_pasting_a_key_still_works(self):
        self.setup('(v._entry.set_text("pasted"), v._saveBtn.emit("clicked", 0), 0)')
        wait(lambda: self.view('v.actor.mapped'), 'the sheet')
        self.assertEqual(self.key(), 'pasted')


class SelectedText(Base):
    def select(self, text, kind='PRIMARY'):
        shell.js(f'T.St.Clipboard.get_default().set_text(T.St.ClipboardType.{kind}, {json.dumps(text)}); 0')

    def test_selected_text(self):
        self.select('i has selected this')
        self.select('copied', 'CLIPBOARD')
        self.open()
        self.assertEqual(self.view('v._entry.text'), '')  # never read without a click
        self.assertTrue(self.view('v._pasteBtn.visible'))
        shell.screenshot('empty-sheet')
        self.view('(v._pasteBtn.emit("clicked", 0), 0)')
        wait(lambda: self.view('v._entry.text') == 'i has selected this', 'the text')
        self.assertFalse(self.view('v._pasteBtn.visible'))
        self.assertTrue(self.view('v._clearBtn.visible'))
        self.assertEqual(FakeAI.requests, [])

    def test_copied_text_when_nothing_is_selected(self):
        self.select('')
        self.select('copied', 'CLIPBOARD')
        self.open()
        self.view('(v._pasteBtn.emit("clicked", 0), 0)')
        wait(lambda: self.view('v._entry.text') == 'copied', 'the text')

    def test_nothing_selected_or_copied(self):
        self.select('')
        self.select('', 'CLIPBOARD')
        self.open()
        self.view('(v._pasteBtn.emit("clicked", 0), 0)')
        wait(lambda: self.status() == 'Select or copy some text first.', 'the message')



class Look(Base):
    """The popup follows the desktop: dark or light, with the theme's accent colour."""
    HELPERS = '''
        T.rgba = c => [c.red, c.green, c.blue, c.alpha / 255];
        T.over = (top, below) => [0, 1, 2].map(i => top[i] * top[3] + below[i] * (1 - top[3])).concat(1);
        T.behind = actor => {
            const layers = [];
            for (let a = actor; a; a = a.get_parent()) {
                if (a instanceof T.St.Widget) layers.push(T.rgba(a.get_theme_node().get_background_color()));
                if (a === T.ext._indicator.menu.box) break;
            }
            return layers.reverse().reduce((below, top) => T.over(top, below), [0, 0, 0, 1]);
        };
        T.contrast = (color, actor) => {
            const back = T.behind(actor);
            const light = c => c.slice(0, 3).map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
                .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
            const [a, b] = [light(T.over(color, back)), light(back)];
            return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
        };
        T.labels = actor => !actor.visible ? [] : actor instanceof T.St.Label ? [actor] : actor.get_children().flatMap(T.labels);
        // Labels with weak contrast. The main button's colours belong to the theme.
        T.weak = () => T.labels(T.ext._indicator.menu.box).filter(l => l.text && !l.get_parent().has_style_class_name?.('default'))
            .map(l => [l.text.slice(0, 30), T.contrast(T.rgba(l.get_theme_node().get_foreground_color()), l)])
            .filter(([, contrast]) => contrast < 4.5);
        0'''

    def setUp(self):
        super().setUp()
        shell.js(self.HELPERS)

    def tearDown(self):
        super().tearDown()
        subprocess.run(['gsettings', 'reset', 'org.gnome.desktop.interface', 'color-scheme'], check=True)

    def scheme(self, name):
        shell.gsettings('org.gnome.desktop.interface', 'color-scheme', name)
        time.sleep(0.5)

    def is_dark(self):
        return shell.js('T.behind(T.ext._indicator.menu.box)[0] < 128')

    def assert_readable(self, dark):
        self.assertEqual(self.is_dark(), dark)
        self.assertEqual(shell.js('T.weak()'), [])

    def assert_marks_readable(self):
        contrast = self.view('(() => { const [r, g, b] = v._removedColor.match(/[0-9a-f]{2}/g).map(x => parseInt(x, 16));'
                             ' return T.contrast([r, g, b, 1], v._resultLabel); })()')
        self.assertGreaterEqual(contrast, 4.5)

    def test_panel_icon_takes_the_panel_colour(self):
        self.assertTrue(shell.js('T.ext._indicator.get_first_child().gicon.to_string()').endswith('-symbolic.svg'))

    def test_main_button_uses_the_accent_colour(self):
        self.open(TYPED)
        same = ('(() => { const b = new T.St.Button({ style_class: "button default" }); T.Main.uiGroup.add_child(b);'
                ' const c = x => x.get_theme_node().get_background_color().to_string();'
                ' const r = [c(b), c(v._submitBtn), c(v._copyBtn)]; b.destroy(); return r; })()')
        theme, submit, copy = self.view(same)
        self.assertEqual([submit, copy], [theme, theme])

    def test_readable_in_dark_and_light(self):
        for scheme, dark in (('prefer-dark', True), ('prefer-light', False)):
            with self.subTest(scheme):
                self.scheme(scheme)
                self.correct()
                self.assert_readable(dark)
                self.assert_marks_readable()
                shell.screenshot(f'{scheme}-result')
                shell.js('T.ext._switchTab("history"); T.ext._historyView._onClearAll(); 0')
                time.sleep(0.3)
                self.assert_readable(dark)
                shell.js('T.ext._switchTab("assistant"); T.ext._assistantView._onClear(); T.ext._assistantView._setStatus("Broken", true); 0')
                time.sleep(0.2)
                self.assert_readable(dark)
                shell.js('T.ext._setSetupNeeded(true); T.ext._setupView.refresh(); 0')
                time.sleep(0.2)
                self.assert_readable(dark)
                shell.screenshot(f'{scheme}-setup')
                shell.js('T.ext._setSetupNeeded(false); T.ext._indicator.menu.close(); 0')
                time.sleep(0.3)

    def test_switching_while_a_result_is_shown(self):
        self.scheme('prefer-dark')
        self.correct()
        self.scheme('prefer-light')
        self.assert_readable(False)
        self.assert_marks_readable()
        self.assertEqual(self.status(), '4 changes')
        shell.js('T.ext._indicator.menu.close(); 0')
        self.scheme('prefer-dark')
        self.open()
        self.assert_readable(True)
        self.assert_marks_readable()


class RandomUse(Base):
    def test_random_use(self):
        """Presses random buttons while answers arrive late. MONKEY_SEED tries another order."""
        seed = int(os.environ.get('MONKEY_SEED', '1'))
        random = Random(seed)
        FakeAI.delay = 0.05
        self.open()
        done = []
        for _ in range(150):
            action = random.choice(['type', 'click', 'click', 'click', 'click', 'click', 'menu', 'restart', 'wait'])
            if action == 'type':
                self.view(f'(v._result || v._cancellable || v._entry.set_text("i goes {len(done)}"), 0)')
            elif action == 'click':
                n = random.randrange(1000)
                action = shell.js('''(() => {
                    const found = [];
                    const walk = a => {
                        if (a instanceof T.St.Button && a.mapped && a.reactive && a.accessible_name !== 'Settings') found.push(a);
                        a.get_children().forEach(walk);
                    };
                    walk(T.ext._indicator.menu.box);
                    const button = found[%d %% found.length];
                    if (!button) return 'nothing';
                    const name = button.accessible_name || button.label;
                    button.emit('clicked', 0);
                    return name;
                })()''' % n)
            elif action == 'menu':
                shell.js('T.ext._indicator.menu.toggle(); 0')
            elif action == 'restart' and random.random() < 0.3:
                shell.js(f'T.Main.extensionManager.disableExtension("{UUID}"); 0')
                wait(lambda: not shell.js('!!T.ext?._indicator'), 'disabled')
                shell.enable()
                shell.js(f'for (const p of T.ext._grammarService._providerFactory.providers) p.baseUrl = "http://127.0.0.1:{server.server_port}"; '
                         'T.ext._indicator.menu.open(); 0')
            elif action == 'wait':
                time.sleep(0.1)
            done.append(action)
            state = self.view('({ result: v._result !== null, busy: v._cancellable !== null, entry: v._entry.visible, '
                              'label: v._resultLabel.visible, copy: v._copyBtn.visible, submit: v._submitBtn.visible })')
            shown = state['result']
            self.assertEqual((state['label'], state['copy'], state['entry'], state['submit']), (shown, shown, not shown, not shown),
                             f'seed {seed}: {done[-8:]}')
            self.assertFalse(state['result'] and state['busy'], f'seed {seed}: {done[-8:]}')
        time.sleep(0.4)
        errors = shell.errors_since(self.log_start)
        self.assertFalse(errors, f'seed {seed}: {done}\n' + '\n'.join(errors[:3]))


class Services(Base):
    def test_gemini_request(self):
        self.correct()
        path, headers, body = FakeAI.requests[0]
        self.assertEqual(path, '/models/gemini-3.5-flash-lite:generateContent')
        self.assertEqual(headers['x-goog-api-key'], 'gemini-key')
        self.assertEqual(body['contents'][0]['parts'][0]['text'], TYPED)

    def test_openrouter_request(self):
        shell.setting('active-provider', 'openrouter')
        self.correct()
        path, headers, body = FakeAI.requests[0]
        self.assertEqual(path, '/chat/completions')
        self.assertEqual(headers['Authorization'], 'Bearer router-key')
        self.assertEqual(len(body['models']), 3)
        for model in body['models']:
            self.assertTrue(model.endswith(':free') or model == 'openrouter/free', model)
        self.assertEqual(self.history()[0]['model'], 'test/model:free')

    def test_chosen_model_that_must_think(self):
        shell.setting('active-provider', 'openrouter')
        shell.setting('openrouter-model', 'a/b:free')
        FakeAI.script = [(400, {'error': {'code': 400, 'message': 'Reasoning is mandatory for this endpoint'}})]
        self.correct()
        self.assertEqual([('reasoning' in body, body['model']) for _, _, body in FakeAI.requests],
                         [(True, 'a/b:free'), (False, 'a/b:free')])
        self.assertEqual(self.status(), '4 changes')

    def test_unchanged_text_has_no_mistakes(self):
        text = REPLY['corrected']
        self.correct(text)
        self.assertEqual(self.status(), 'No changes needed')
        self.assertEqual(self.history()[0]['notes']['mistakes'], [])

    def test_retired_gemini_model(self):
        shell.setting('gemini-model', 'gemini-1.5-flash')
        shell.js_async('T.ext._grammarService.provider.testKey("k", {model: "gemini-1.5-flash"})')
        self.assertEqual(FakeAI.requests[0][0], '/models/gemini-3.5-flash-lite:generateContent')

    def test_style_and_explanation_settings(self):
        shell.setting('writing-style', 'original')
        shell.setting('explain-mistakes', 'false')
        self.correct()
        prompt = FakeAI.requests[0][2]['system_instruction']['parts'][0]['text']
        self.assertIn("writer's own tone", prompt)
        self.assertNotIn('"mistakes"', prompt)


class MoreServices(Base):
    KEYS = ('openai', 'anthropic', 'groq', 'mistral', 'custom')

    def setUp(self):
        super().setUp()
        for service in self.KEYS:
            self.save_key(service, f'{service}-key')

    def test_openrouter_is_the_default(self):
        shell.reset_settings()
        time.sleep(0.2)
        self.assertEqual(shell.js('T.ext._grammarService.provider.id'), 'openrouter')

    def test_chat_services(self):
        for service, model in (('openai', 'gpt-6-luna'), ('groq', 'openai/gpt-oss-120b'), ('mistral', 'mistral-5-flash')):
            with self.subTest(service):
                shell.setting('active-provider', service)
                FakeAI.requests = []
                self.view('(v._result && v._onClear(), 0)')
                self.correct()
                self.assertEqual(self.status(), '4 changes')
                path, headers, body = FakeAI.requests[0]
                self.assertEqual((path, headers['Authorization'], body['model']), ('/chat/completions', f'Bearer {service}-key', model))
                self.assertEqual(body['messages'][1], {'role': 'user', 'content': TYPED})
                self.assertNotIn('temperature', body)
                self.assertNotIn('models', body)

    def test_claude(self):
        shell.setting('active-provider', 'anthropic')
        self.correct()
        self.assertEqual(self.status(), '4 changes')
        path, headers, body = FakeAI.requests[0]
        headers = {name.lower(): value for name, value in headers.items()}
        self.assertEqual((path, headers['x-api-key'], headers['anthropic-version']), ('/messages', 'anthropic-key', '2023-06-01'))
        self.assertNotIn('authorization', headers)
        self.assertEqual((body['model'], body['messages']), ('claude-haiku-5-5', [{'role': 'user', 'content': TYPED}]))
        self.assertIn('JSON', body['system'])

    def test_own_service(self):
        shell.setting('active-provider', 'custom')
        self.open()
        wait(lambda: shell.js('T.ext._setupView.actor.mapped'), 'the setup')
        self.assertFalse(shell.js('T.ext._setupView._entry.visible'))
        shell.js('T.ext._indicator.menu.close(); 0')
        shell.setting('custom-url', f'http://localhost:{server.server_port}/v1/')
        shell.setting('custom-model', 'my-model')
        shell.js_async('T.ext._grammarService._secretService.clearApiKey("custom")')
        self.correct()
        self.assertEqual(self.status(), '4 changes')
        path, headers, body = FakeAI.requests[0]
        self.assertEqual((path, body['model']), ('/v1/chat/completions', 'my-model'))
        self.assertNotIn('Authorization', headers)

    def test_new_gemini_models(self):
        for model, sent, level in (('gemini-helium', 'gemini-helium', 'minimal'), ('gemini-4-hydrogen', 'gemini-4-hydrogen', 'low'),
                                   ('gemini-3.7-flash', 'gemini-3.8-flash', 'low'), ('gemini-2.5-flash', 'gemini-3.5-flash-lite', 'minimal')):
            with self.subTest(model):
                shell.setting('gemini-model', model)
                FakeAI.requests = []
                self.view('(v._result && v._onClear(), 0)')
                self.correct()
                path, _, body = FakeAI.requests[0]
                self.assertEqual(path, f'/models/{sent}:generateContent')
                self.assertEqual(body['generationConfig']['thinkingConfig'], {'thinkingLevel': level})
                self.assertNotIn('temperature', body['generationConfig'])


class UnsafeAddress(Base):
    expect_errors = True
    service = 'custom'

    def test_unsafe_addresses_get_nothing(self):
        shell.setting('custom-model', 'm')
        self.save_key('custom', 'secret')
        for url in ('http://example.com/v1', 'ftp://example.com', 'http://localhost.example.com/v1', 'http://localhost@example.com/v1', 'nonsense'):
            with self.subTest(url):
                shell.setting('custom-url', url)
                self.correct()
                self.assertIn('must start with https://', self.status())


class Errors(Base):
    expect_errors = True

    def test_messages(self):
        shell.setting('active-provider', 'openrouter')
        for answer, expected in [
            ((401, {'error': {'code': 401, 'message': 'x'}}), 'did not accept your API key'),
            ((429, {'error': {'code': 429, 'message': 'x'}}), 'busy or your limit is used up'),
            ((200, {'error': {'code': 502, 'message': 'Provider down'}}), 'having problems. Try again later. (Provider down)'),
            ((200, {'choices': [{'message': {'content': 'Sure!'}}]}), 'could not be read'),
            ((200, {'choices': [{'finish_reason': 'length', 'message': {'content': '{"corr'}}]}), 'too long for this model'),
            ((503, {}), 'OpenRouter is having problems. Try again later.'),
            ((403, {'error': {'code': 403, 'message': 'Your input was flagged'}}), 'Your input was flagged'),
        ]:
            FakeAI.script = [answer]
            self.correct()
            self.assertIn(expected, self.status())
        shell.screenshot('error')

    def test_gemini_messages(self):
        for answer, expected in [
            ((400, {'error': {'code': 400, 'message': 'API key not valid. Please pass a valid API key.'}}), 'did not accept your API key'),
            ((400, {'error': {'code': 400, 'message': 'Bad temperature'}}), 'Google Gemini error: Bad temperature'),
            ((200, {'candidates': [{'finishReason': 'MAX_TOKENS', 'content': {'parts': [{'text': '{"corr'}]}}]}), 'too long to correct in one go'),
            ((200, {'candidates': [{'content': {'parts': [{'text': 'Let me think', 'thought': True}]}}]}), 'empty reply'),
        ]:
            FakeAI.script = [answer]
            self.correct()
            self.assertIn(expected, self.status())

    def test_error_keeps_keyboard_focus(self):
        FakeAI.script = [(429, {})]
        self.open(TYPED)
        self.view('(v._submitBtn.grab_key_focus(), 0)')
        shell.js('T.press([T.Clutter.KEY_Return]); 0')
        wait(lambda: 'busy' in self.status(), 'the error')
        self.assertTrue(shell.js('!!global.stage.key_focus && T.ext._assistantView.actor.contains(global.stage.key_focus)'))

    def test_keyring_cannot_be_opened(self):
        shell.js('T.ext._grammarService._secretService.getApiKey = () => Promise.reject(new Error("GDBus.Error: no such thing")); 0')
        self.correct()
        self.assertTrue(self.status().startswith('Could not read your API key from the keyring.'), self.status())
        self.assertEqual(self.view('v._entry.text'), TYPED)
        self.assertEqual(FakeAI.requests, [])

    def test_gemini_refuses_text(self):
        for answer in ({'promptFeedback': {'blockReason': 'SAFETY'}}, {'candidates': [{'finishReason': 'SAFETY'}]}):
            FakeAI.script = [(200, answer)]
            self.correct()
            self.assertEqual(self.status(), 'Gemini refused to correct this text.')

    def test_missing_key(self):
        shell.js_async('T.ext._grammarService._secretService.clearApiKey("gemini")')
        self.correct()
        self.assertEqual(self.status(), 'Add your Google Gemini API key in Settings first.')
        self.assertEqual(FakeAI.requests, [])


class History(Base):
    def test_open_entry_with_notes(self):
        self.correct()
        self.view('(v._onClear(), 0)')
        shell.js('T.ext._switchTab("history"); 0')
        time.sleep(0.3)
        shell.screenshot('history')
        shell.js_async('T.ext._grammarService.historyService.getEntries().then(e => T.ext._historyView._onOpen(e[0]))')
        time.sleep(0.2)
        self.assertEqual(len(self.view('v._wrapped.map(l => l.text)')), 4)

    def test_opening_an_entry_keeps_unsent_text(self):
        self.correct()
        self.view('(v._onClear(), 0)')
        self.view('(v._entry.set_text("Half-written"), 0)')
        shell.js_async('T.ext._grammarService.historyService.getEntries().then(e => T.ext._historyView._onOpen(e[0]))')
        self.view('(v._onClear(), 0)')
        self.assertEqual(self.view('v._entry.get_text()'), 'Half-written')
        self.view('(v._onClear(), 0)')
        self.assertEqual(self.view('v._entry.get_text()'), '')

    def test_reopening_shows_the_current_list(self):
        self.correct()
        shell.js('T.ext._switchTab("history"); 0')
        time.sleep(0.3)
        shell.js('T.ext._indicator.menu.close(); 0')
        with open(HISTORY, 'w') as f:  # cleared in Settings
            f.write('[]')
        self.open()
        self.assertEqual(shell.js('T.ext._historyView._list.get_n_children()'), 0)

    def test_entries_without_id_are_not_deleted_together(self):
        entry = {'timestamp': 1700000000, 'originalText': 'a', 'correctedText': 'b'}
        os.makedirs(os.path.dirname(HISTORY), exist_ok=True)
        with open(HISTORY, 'w') as f:
            json.dump([entry, entry, {**entry, 'id': 'x'}], f)
        self.addCleanup(lambda: [os.remove(f) for f in glob.glob(HISTORY + '.damaged-*')])
        self.assertEqual(shell.js_async('T.ext._grammarService.historyService.getEntries().then(e => e.map(x => x.id))'), ['x'])

    def test_impossible_date_does_not_break_the_list(self):
        os.makedirs(os.path.dirname(HISTORY), exist_ok=True)
        entry = {'originalText': 'a', 'correctedText': 'b'}
        with open(HISTORY, 'w') as f:
            json.dump([{**entry, 'id': '1', 'timestamp': 10 ** 15}, {**entry, 'id': '3', 'timestamp': 10 ** 19}, {**entry, 'id': '2', 'timestamp': 1700000000}], f)
        self.open()
        shell.js('T.ext._switchTab("history"); 0')
        time.sleep(0.4)
        self.assertEqual(shell.js('T.ext._historyView._rows.length'), 1)

    def test_unsent_texts_survive_several_opened_entries(self):
        self.correct()
        entry = json.dumps(self.history()[0])
        self.view('(v._onClear(), v._entry.set_text("half written"), 0)')
        self.view(f'(v.showEntry({entry}), v._onEdit(), v.showEntry({entry}), 0)')
        self.view('(v._onEdit(), v._entry.set_text("changed old text"), 0)')
        self.view(f'(v.showEntry({entry}), 0)')
        texts = [self.view('(v._onClear(), v._entry.text)') for _ in range(3)]
        self.assertEqual(texts, ['changed old text', 'half written', ''])

    def test_entry_from_older_version(self):
        self.open()
        shell.js('T.ext._assistantView.showEntry({originalText: "i goes", correctedText: "I go", changes: "| a | b |"}); 0')
        self.assertEqual(self.status(), '1 change')

    def test_cleared_elsewhere_stays_cleared(self):
        self.correct('first')
        with open(HISTORY, 'w') as f:  # what Settings does
            f.write('[]')
        self.view('(v._onClear(), 0)')
        self.correct('second')
        self.assertEqual([e['originalText'] for e in self.history()], ['second'])

    def click_clear_all(self):
        shell.js('T.ext._historyView._clearAllBtn.emit("clicked", 0); 0')
        time.sleep(0.3)

    def test_clear_all_needs_a_second_click(self):
        self.correct()
        shell.js('T.ext._switchTab("history"); 0')
        time.sleep(0.3)
        self.click_clear_all()
        self.assertEqual(len(self.history()), 1)
        shell.screenshot('clear-all')
        # Leaving the tab takes the question back.
        shell.js('T.ext._switchTab("assistant"); T.ext._switchTab("history"); 0')
        time.sleep(0.3)
        self.click_clear_all()
        self.assertEqual(len(self.history()), 1)
        time.sleep(0.4)
        self.click_clear_all()
        self.assertEqual(self.history(), [])

    def test_clear_all_question_goes_away(self):
        self.correct()
        shell.js('T.ext._switchTab("history"); 0')
        time.sleep(0.3)
        self.click_clear_all()
        label = 'T.ext._historyView._clearAllBtn.label'
        self.assertNotEqual(shell.js(label), 'Clear all')
        wait(lambda: shell.js(label) == 'Clear all', 'the question to go away', 6)
        self.click_clear_all()
        self.assertEqual(len(self.history()), 1)

    def test_text_that_is_not_in_the_history_is_kept(self):
        self.correct('first text')
        self.view('(v._onClear(), 0)')
        self.correct('second text')
        self.view('(v._onEdit(), 0)')
        second = self.history()[0]['id']
        shell.js_async(f'T.ext._grammarService.historyService.deleteEntry("{second}")')
        shell.js('T.ext._switchTab("history"); 0')
        time.sleep(0.4)
        shell.js('T.ext._historyView._rows[0].get_first_child().emit("clicked", 0); 0')
        self.assertEqual(self.view('v._entry.text'), 'first text')
        self.assertEqual(self.view('(v._onClear(), v._entry.text)'), 'second text')

    def test_double_click_does_not_clear(self):
        self.correct()
        shell.js('T.ext._switchTab("history"); 0')
        time.sleep(0.3)
        shell.js('for (const _ of [1, 2]) T.ext._historyView._clearAllBtn.emit("clicked", 0); 0')
        time.sleep(0.3)
        self.assertEqual(len(self.history()), 1)

    def test_limit(self):
        shell.setting('history-max-items', '2')
        shell.js_async('Promise.all([1, 2, 3].map(n => T.ext._grammarService.historyService.addEntry('
                       '{originalText: `${n}`, correctedText: `${n}`, notes: null, provider: "x", model: "y"})))')
        self.assertEqual([e['originalText'] for e in self.history()], ['3', '2'])


    def test_only_the_user_can_read_it(self):
        self.correct()
        self.assertEqual(stat.S_IMODE(os.stat(HISTORY).st_mode), 0o600)
        os.chmod(HISTORY, 0o644)  # written by an older version
        self.view('(v._onClear(), 0)')
        self.correct()
        self.assertEqual(stat.S_IMODE(os.stat(HISTORY).st_mode), 0o600)

    def test_bad_entries_are_skipped(self):
        os.makedirs(os.path.dirname(HISTORY), exist_ok=True)
        good = {'id': 'x', 'timestamp': 1700000000, 'originalText': 'a', 'correctedText': 'b'}
        with open(HISTORY, 'w') as f:
            json.dump([None, {'id': 'y'}, good, {**good, 'timestamp': 'soon'}], f)
        self.assertEqual(shell.js_async('T.ext._grammarService.historyService.getEntries().then(e => e.length)'), 1)


class HistoryList(Base):
    def test_large_history(self):
        os.makedirs(os.path.dirname(HISTORY), exist_ok=True)
        with open(HISTORY, 'w') as f:
            json.dump([{'id': str(i), 'timestamp': 1700000000 - i * 9000, 'originalText': f'text {i}', 'correctedText': f'Text {i}.'}
                       for i in range(1000)], f)
        rows = 'T.ext._historyView._list.get_children().filter(c => c.style_class === "gnex-history-row").length'
        self.open()
        shell.js('T.ext._switchTab("history"); 0')
        wait(lambda: shell.js(rows) > 0, 'rows')
        self.assertEqual(shell.js(rows), 50)
        self.assertEqual(shell.js('T.ext._historyView._countLabel.text'), '1000 corrections')
        shell.js('T.ext._historyView._moreBtn.emit("clicked", 0); 0')
        self.assertEqual(shell.js(rows), 100)
        shell.screenshot('large-history')

    def test_reopening_shows_one_page(self):
        os.makedirs(os.path.dirname(HISTORY), exist_ok=True)
        with open(HISTORY, 'w') as f:
            json.dump([{'id': str(i), 'timestamp': 1700000000, 'originalText': 'a', 'correctedText': 'b'} for i in range(1000)], f)
        rows = 'T.ext._historyView._rows.length'
        self.open()
        shell.js('T.ext._switchTab("history"); 0')
        wait(lambda: shell.js(rows) == 50, 'rows')
        shell.js('T.ext._historyView._showMore(950); 0')
        shell.js('T.ext._switchTab("assistant"); T.ext._switchTab("history"); 0')
        wait(lambda: shell.js(rows) == 50, 'one page of rows')

    def test_show_older_keeps_focus(self):
        os.makedirs(os.path.dirname(HISTORY), exist_ok=True)
        with open(HISTORY, 'w') as f:
            json.dump([{'id': str(i), 'timestamp': 1700000000, 'originalText': 'a', 'correctedText': 'b'} for i in range(60)], f)
        self.open()
        shell.js('T.ext._switchTab("history"); 0')
        wait(lambda: shell.js('T.ext._historyView._rows.length') == 50, 'rows')
        time.sleep(0.2)
        shell.js('T.ext._historyView._moreBtn.grab_key_focus(); T.ext._historyView._moreBtn.emit("clicked", 0); 0')
        time.sleep(0.3)
        self.assertEqual(shell.js('T.ext._historyView._rows.findIndex(r => r.contains(global.stage.key_focus ?? global.stage))'), 50)

    def test_keyboard_use(self):
        os.makedirs(os.path.dirname(HISTORY), exist_ok=True)
        with open(HISTORY, 'w') as f:
            json.dump([{'id': str(i), 'timestamp': 1700000000, 'originalText': f'text {i}', 'correctedText': f'Text {i}.'}
                       for i in range(30)], f)
        self.open()
        shell.js('T.ext._switchTab("history"); 0')
        time.sleep(0.5)
        shell.js('T.rows = () => T.ext._historyView._list.get_children().filter(c => c.style_class === "gnex-history-row"); 0')
        # Focus scrolls into view.
        shell.js('T.rows()[25].get_last_child().grab_key_focus(); 0')
        time.sleep(0.5)
        self.assertGreater(shell.js('T.ext._historyView._scrollView.get_vadjustment().value'), 200)
        # Deleting moves focus to the next entry.
        shell.js('T.rows()[25].get_last_child().emit("clicked", 0); 0')
        time.sleep(0.5)
        self.assertEqual(len(self.history()), 29)
        self.assertEqual(shell.js('T.rows().findIndex(r => r.get_last_child() === global.stage.key_focus)'), 25)
        # Deleting the only entry leaves focus in the popup.
        shell.js_async('T.ext._grammarService.historyService._change(e => e.slice(0, 1)).then(() => T.ext._historyView.refresh())')
        shell.js('T.rows()[0].get_last_child().grab_key_focus(); T.rows()[0].get_last_child().emit("clicked", 0); 0')
        time.sleep(0.5)
        self.assertTrue(shell.js('global.stage.key_focus === T.ext._tabButtons.history'))

    def test_double_click_deletes_one_entry(self):
        os.makedirs(os.path.dirname(HISTORY), exist_ok=True)
        with open(HISTORY, 'w') as f:
            json.dump([{'id': str(i), 'timestamp': 1700000000, 'originalText': 'a', 'correctedText': 'b'} for i in range(4)], f)
        self.open()
        shell.js('T.ext._switchTab("history"); 0')
        time.sleep(0.4)
        for _ in range(2):
            shell.js('T.ext._historyView._rows[0].get_last_child().emit("clicked", 0); 0')
            time.sleep(0.15)
        time.sleep(0.3)
        self.assertEqual(len(self.history()), 3)

    def test_hidden_list_is_not_rebuilt(self):
        self.correct()
        self.assertEqual(shell.js('T.ext._historyView._list.get_n_children()'), 0)


class DamagedHistory(Base):
    expect_errors = True

    def test_entries_that_cannot_be_shown_are_kept(self):
        os.makedirs(os.path.dirname(HISTORY), exist_ok=True)
        with open(HISTORY, 'w') as f:
            json.dump([{'correctedText': 'no original'}], f)
        self.correct()
        self.assertEqual(len(self.history()), 1)
        kept = glob.glob(HISTORY + '.damaged-*')
        self.addCleanup(lambda: [os.remove(f) for f in kept])
        self.assertEqual([json.load(open(f)) for f in kept], [[{'correctedText': 'no original'}]])

    def test_correction_is_shown_when_it_cannot_be_saved(self):
        folder = os.path.dirname(HISTORY)
        shutil.rmtree(folder, ignore_errors=True)
        with open(folder, 'w'):  # a file where the folder should be
            pass
        self.addCleanup(os.remove, folder)
        self.correct()
        self.assertEqual(self.status(), '4 changes. Could not save it to your history.')

    def test_clearing_also_deletes_the_kept_copies(self):
        folder = os.path.dirname(HISTORY)
        os.makedirs(folder, exist_ok=True)
        with open(HISTORY + '.damaged-1', 'w') as f:
            f.write('old private text')
        with open(f'{folder}/notes.txt', 'w') as f:
            f.write('not ours')
        self.addCleanup(os.remove, f'{folder}/notes.txt')
        with open(HISTORY, 'w') as f:
            f.write('{"private": tru')
        shell.js_async('T.ext._grammarService.historyService.clear()')
        self.assertEqual(sorted(os.listdir(folder)), ['history.json', 'notes.txt'])
        self.assertEqual(self.history(), [])

    def test_unreadable_file_is_kept(self):
        self.correct()
        with open(HISTORY, 'w') as f:
            f.write('[{"originalText": "precious"')
        self.view('(v._onClear(), 0)')
        self.correct()
        self.assertEqual(len(self.history()), 1)
        kept = glob.glob(HISTORY + '.damaged-*')
        self.addCleanup(lambda: [os.remove(f) for f in kept])
        self.assertEqual([open(f).read() for f in kept], ['[{"originalText": "precious"'])


class Settings(Base):
    def setUp(self):
        super().setUp()
        self.app = subprocess.Popen(['gjs', '-m', '/src/tests/settings_window.js', UUID,
                                     f'http://127.0.0.1:{server.server_port}'], text=True,
                                    stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        self.addCleanup(self.app.kill)
        wait(lambda: self.js('!!row("Service")'), 'the settings window', 10)

    def js(self, code):
        self.app.stdin.write(code + '\n')
        self.app.stdin.flush()
        answer = json.loads(self.app.stdout.readline())
        self.assertNotIn('error', answer)
        return answer['value']

    def get(self, key):
        return subprocess.check_output(['gsettings', '--schemadir', f'{EXT_DIR}/schemas', 'get', SCHEMA, key], text=True).strip()

    def test_choices_are_saved(self):
        wait(lambda: shell.js('global.get_window_actors().some(a => a.mapped && a.meta_window.title?.includes("AI Grammar Checker"))'),
             'the window to show', 10)
        time.sleep(0.5)
        shell.screenshot('settings')
        self.js('row("Service").selected = 0; row("Writing Style").selected = 1; row("Explain My Mistakes").active = false; 0')
        time.sleep(0.2)
        self.assertEqual(self.get('active-provider'), "'openrouter'")
        self.assertEqual(self.get('writing-style'), "'original'")
        self.assertEqual(self.get('explain-mistakes'), 'false')

    def test_menu_names_are_not_cut_off(self):
        def cut_off():
            return self.js('all(Gtk.Label).filter(l => l.get_mapped() && l.get_layout().is_ellipsized()).map(l => l.get_text())')
        shell.js('T.Main.messageTray.getSources().forEach(s => s.destroy()); 0')
        self.js('row("Explain My Mistakes").grab_focus(); 0')  # scrolls to it
        time.sleep(0.6)
        self.js('row("Writing Style").activate(); 0')
        wait(lambda: self.js('all(Gtk.Label).filter(l => l.get_mapped() && l.get_text() === "Simple workplace English").length') == 2,
             'the open menu')
        time.sleep(0.4)
        shell.screenshot('settings-menu')
        self.assertEqual(cut_off(), [])
        ticks = 'all(Gtk.Image).filter(i => i.get_mapped() && i.icon_name === "object-select-symbolic" && i.opacity > 0).length'
        self.assertEqual(self.js(ticks), 1)
        self.js('row("Writing Style").selected = 1; 0')
        self.assertEqual(self.js(ticks), 1)

    def test_shortcut_needs_a_modifier(self):
        for typed, saved in [('g', '<Super><Alt>g'), ('<Shift>g', '<Super><Alt>g'), ('nonsense', '<Super><Alt>g'),
                             ('<Control><Alt>k', '<Control><Alt>k'), ('F9', 'F9')]:
            self.js(f'row("Toggle Popup Shortcut").text = {json.dumps(typed)}; 0')
            time.sleep(0.15)
            self.assertEqual(self.get('shortcut-toggle').replace('<Primary>', '<Control>'), f"['{saved}']", typed)
            self.assertEqual(self.js('row("Toggle Popup Shortcut").has_css_class("error")'), typed != saved, typed)

    def test_shortcut_reset_message_shows(self):
        self.js('all(Gtk.Button).find(b => b.label === "Reset").emit("clicked"); 0')
        time.sleep(0.3)
        labels = self.js('all(Gtk.Label).map(l => l.get_text())')
        self.assertIn('Shortcut reset to <Super><Alt>g', labels)

    def click(self, label, service='Google Gemini'):
        self.js(f'buttonOf("{service}", "{label}").emit("clicked"); 0')

    def wait_for_text(self, text):
        wait(lambda: self.js(f'all(Gtk.Label).some(l => l.get_text() === {json.dumps(text)})'), text)

    def test_test_key(self):
        self.js('row("OpenRouter API Key").text = "typed-key"; 0')
        FakeAI.script = [(200, {'data': {}}), (401, {'error': {'code': 401, 'message': 'x'}})]
        self.click('Test Key', 'OpenRouter')
        self.wait_for_text('This key works. Click Save Key to use it.')
        self.assertEqual((FakeAI.requests[0][0], FakeAI.requests[0][1]['Authorization']), ('/key', 'Bearer typed-key'))
        self.click('Test Key', 'OpenRouter')
        # The new message must not wait for the old one to disappear.
        wait(lambda: self.js('all(Gtk.Label).some(l => l.get_text().startsWith("OpenRouter did not accept"))'), 'the error', 2)

    def test_testing_a_new_key_reminds_to_save(self):
        wait(lambda: self.js('row("OpenRouter API Key").text') == 'router-key', 'the saved key')
        FakeAI.script = [(200, {'data': {}})] * 3
        self.click('Test Key', 'OpenRouter')
        self.wait_for_text('Your OpenRouter key works.')
        self.js('row("OpenRouter API Key").text = "typed-key"; 0')
        self.click('Test Key', 'OpenRouter')
        self.wait_for_text('This key works. Click Save Key to use it.')
        self.click('Save Key', 'OpenRouter')
        self.wait_for_text('OpenRouter key saved.')
        self.click('Test Key', 'OpenRouter')
        self.wait_for_text('Your OpenRouter key works.')

    def test_removing_a_key(self):
        wait(lambda: self.js('row("Google Gemini API Key").text') == 'gemini-key', 'the saved key')
        self.js('row("Google Gemini API Key").text = " "; 0')
        self.click('Test Key')
        self.wait_for_text('Enter a key first.')
        self.assertEqual(FakeAI.requests, [])
        self.click('Save Key')
        self.wait_for_text('Google Gemini key removed.')
        self.assertIsNone(shell.js_async('T.ext._grammarService._secretService.getApiKey("gemini")'))

    def test_saved_model_that_is_not_in_the_list(self):
        shell.setting('openrouter-model', 'gone/model:free')
        FakeAI.script = [(200, {'data': [{'id': 'a/one:free'}]})]
        self.click('Load List', 'OpenRouter')
        self.wait_for_text('1 free model available')
        self.assertEqual(self.js('modelOf("OpenRouter").selected_item.string'), 'gone/model:free')
        self.assertEqual(self.get('openrouter-model'), "'gone/model:free'")

    def test_load_free_models(self):
        text = {'architecture': {'output_modalities': ['text']}}
        FakeAI.script = [(200, {'data': [
            {'id': 'b/two:free', **text}, {'id': 'a/one:free', **text}, {'id': '~a/latest:free', **text}, {'id': 'a/paid', **text},
            {'id': 'a/image:free', 'architecture': {'output_modalities': ['image']}}]})]
        self.click('Load List', 'OpenRouter')
        self.wait_for_text('2 free models available')
        model = 'modelOf("OpenRouter")'
        names = self.js(f'[...Array({model}.model.get_n_items()).keys()].map(i => {model}.model.get_string(i))')
        self.assertEqual(names, ['Automatic (free)', 'a/one:free', 'b/two:free'])
        self.assertEqual(self.get('openrouter-model'), "'automatic'")
        self.js(f'{model}.selected = 2; 0')
        time.sleep(0.2)
        self.assertEqual(self.get('openrouter-model'), "'b/two:free'")

    def test_only_the_chosen_service_shows(self):
        services = ['OpenRouter', 'Google Gemini', 'OpenAI', 'Claude', 'Groq', 'Mistral', 'Other service']
        for number, service in enumerate(services):
            self.js(f'row("Service").selected = {number}; 0')
            time.sleep(0.1)
            self.assertEqual([name for name in services if self.js(f'group("{name}").visible')], [service])
        shell.screenshot('settings-other')

    def test_sign_in_from_settings(self):
        self.js('globalThis.urls = []; Gtk.UriLauncher.prototype.launch = function () { urls.push(this.uri); }; 0')
        self.click('Sign in', 'OpenRouter')
        wait(lambda: self.js('urls.length'), 'the browser to open')
        ask = urllib.parse.parse_qs(urllib.parse.urlparse(self.js('urls[0]')).query)
        FakeAI.script = [(200, {'key': 'from-settings'})]
        urllib.request.urlopen(f'{ask["callback_url"][0]}?code=c&state={ask["state"][0]}', timeout=5).read()
        self.wait_for_text('You are signed in to OpenRouter.')
        self.assertEqual(self.js('row("OpenRouter API Key").text'), 'from-settings')
        self.assertEqual(shell.js_async('T.ext._grammarService._secretService.getApiKey("openrouter")'), 'from-settings')

    def test_load_models_of_other_services(self):
        for service, reply, expected in (
            ('Groq', {'data': [{'id': 'whisper-large-v3'}, {'id': 'qwen/qwen3.8-27b'}]}, 'qwen/qwen3.8-27b'),
            ('Google Gemini', {'models': [
                {'name': 'models/gemini-next', 'supportedGenerationMethods': ['generateContent']},
                {'name': 'models/gemini-next-pro', 'supportedGenerationMethods': ['generateContent']},
                {'name': 'models/gemini-next-tts', 'supportedGenerationMethods': ['generateContent']},
                {'name': 'models/embedding-1', 'supportedGenerationMethods': ['embedContent']}]}, 'gemini-next'),
        ):
            FakeAI.script = [(200, reply)]
            self.js(f'row("{service} API Key").text = "k"; 0')
            self.click('Load List', service)
            self.wait_for_text('1 model available' if service == 'Groq' else '2 models available')
            names = self.js(f'(m => [...Array(m.get_n_items()).keys()].map(i => m.get_string(i)))(modelOf("{service}").model)')
            self.assertIn(expected, names)
            self.assertFalse([n for n in names if 'whisper' in n or 'tts' in n or 'embedding' in n], names)

    def test_history_limit(self):
        self.js('row("Corrections to Keep").value = 25; 0')
        time.sleep(0.2)
        self.assertEqual(self.get('history-max-items'), '25')

    def test_clearing_history_asks_first(self):
        self.correct()
        click = 'all(Gtk.Button).find(b => b.label === "Clear All History").emit("clicked"); 0'
        dialog = 'Gtk.Window.list_toplevels().find(w => w instanceof Adw.MessageDialog && w.visible)'
        for answer, left in (('cancel', 1), ('clear', 0)):
            self.js(click)
            wait(lambda: self.js(f'!!{dialog}'), 'the question')
            time.sleep(0.3)
            self.assertEqual(len(self.history()), 1)
            self.js(f'{dialog}.response("{answer}"); 0')
            time.sleep(0.4)
            self.assertEqual(len(self.history()), left)

    def test_all_texts_show(self):
        with open(f'{OUTPUT}/session.log') as f:
            self.assertNotIn('Failed to set text', f.read())

    def test_each_service_has_its_own_key(self):
        wait(lambda: self.js('row("OpenRouter API Key").text') == 'router-key', 'the saved key')
        self.assertEqual(self.js('row("Google Gemini API Key").text'), 'gemini-key')
        self.js('row("OpenRouter API Key").text = " new-key "; '
                'buttonOf("OpenRouter", "Save Key").emit("clicked"); 0')
        read = lambda p: shell.js_async(f'T.ext._grammarService._secretService.getApiKey("{p}")')
        wait(lambda: read('openrouter') == 'new-key', 'the new key')
        self.assertEqual(read('gemini'), 'gemini-key')


class Package(unittest.TestCase):
    def test_contains_exactly_the_extension(self):
        build = f'{HOME}/build'
        shutil.copytree('/src', build, ignore=NOT_SOURCE)
        self.addCleanup(shutil.rmtree, build)
        # pack.sh only uses unzip to print a list, and it is not in the image.
        with open(f'{build}/unzip', 'w') as f:
            f.write('#!/bin/sh\n')
        os.chmod(f.name, 0o755)
        subprocess.run(['bash', 'pack.sh'], cwd=build, check=True, stdout=subprocess.DEVNULL,
                       env={**os.environ, 'PATH': f'{build}:{os.environ["PATH"]}'})
        expected = {'metadata.json', 'extension.js', 'prefs.js', 'stylesheet.css', 'LICENSE', f'schemas/{SCHEMA}.gschema.xml'}
        for folder in ('lib', 'ui', 'icons'):
            expected |= {os.path.relpath(os.path.join(d, f), '/src') for d, _, files in os.walk(f'/src/{folder}') for f in files}
        with zipfile.ZipFile(f'{build}/{UUID}.shell-extension.zip') as package:
            packed = {name for name in package.namelist() if not name.endswith('/')}
        self.assertEqual(packed - {'schemas/gschemas.compiled'}, expected)

    def test_follows_the_store_rules(self):
        """https://gjs.guide/extensions/review-guidelines/review-guidelines.html"""
        code = {f: open(f).read() for f in glob.glob('/src/*.js') + glob.glob('/src/ui/*.js') + glob.glob('/src/lib/**/*.js', recursive=True)}
        with open('/src/metadata.json') as f:
            metadata = json.load(f)
        self.assertNotIn('version', metadata)  # set by the store
        self.assertIn('clipboard', metadata['description'])
        for icon in os.listdir('/src/icons'):
            self.assertTrue(any(icon in text for text in code.values()), f'{icon} is not used')
        self.assertIn('51', metadata['shell-version'])
        for name, text in code.items():
            if not name.endswith('verticalBox.js'):
                self.assertNotIn('vertical: true', text, f'{name}: GNOME 51 removed it, use createVerticalBox')
            imports = re.findall(r"from 'gi://(\w+)", text)
            forbidden = {'Clutter', 'Meta', 'St', 'Shell'} if name.endswith('prefs.js') else {'Gtk', 'Gdk', 'Adw'}
            if '/lib/' in name:
                forbidden |= {'Clutter', 'Meta', 'St', 'Shell'}
            self.assertFalse(forbidden & set(imports), name)


class Install(unittest.TestCase):
    """Runs the scripts with a made-up home folder and gnome-extensions command."""

    def setUp(self):
        self.root = f'{HOME}/install-test'
        shutil.copytree('/src', f'{self.root}/src', ignore=NOT_SOURCE)
        self.addCleanup(shutil.rmtree, self.root)
        self.target = f'{self.root}/home/.local/share/gnome-shell/extensions/{UUID}'

    def run_script(self, name, enable_works=True):
        os.makedirs(f'{self.root}/bin', exist_ok=True)
        with open(f'{self.root}/bin/gnome-extensions', 'w') as f:
            f.write(f'#!/bin/sh\necho "$@" >> {self.root}/calls\n'
                    + ('' if enable_works else '[ "$1" != enable ] || { echo "does not exist" >&2; exit 2; }\n'))
        os.chmod(f.name, 0o755)
        env = {**os.environ, 'HOME': f'{self.root}/home', 'PATH': f'{self.root}/bin:{os.environ["PATH"]}'}
        return subprocess.run(['bash', f'{self.root}/src/{name}'], env=env, text=True, capture_output=True, timeout=20)

    def test_installs_and_removes_old_files(self):
        os.makedirs(f'{self.target}/lib')
        with open(f'{self.target}/lib/deleted-long-ago.js', 'w'):
            pass
        done = self.run_script('install.sh')
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(sorted(os.listdir(f'{self.target}/lib')), sorted(os.listdir('/src/lib')))
        for name in ('metadata.json', 'extension.js', 'prefs.js', 'stylesheet.css', 'LICENSE', 'ui', 'icons', 'schemas/gschemas.compiled'):
            self.assertTrue(os.path.exists(f'{self.target}/{name}'), name)
        self.assertFalse(os.path.exists(f'{self.target}/tests'))

    def test_never_deletes_a_linked_source(self):
        os.makedirs(os.path.dirname(self.target))
        os.symlink(f'{self.root}/src', self.target)
        files = sorted(os.listdir(f'{self.root}/src/lib'))
        done = self.run_script('install.sh')
        self.assertEqual(sorted(os.listdir(f'{self.root}/src/lib')), files)
        self.assertEqual(done.returncode, 0, done.stderr)

    def test_stops_when_linked_to_another_folder(self):
        other = f'{self.root}/other'
        os.makedirs(f'{other}/lib')
        os.makedirs(os.path.dirname(self.target))
        os.symlink(other, self.target)
        done = self.run_script('install.sh')
        self.assertEqual(os.listdir(other), ['lib'])
        self.assertNotEqual(done.returncode, 0)
        self.assertIn('is a link', done.stderr)

    def test_first_install_says_what_to_do_next(self):
        done = self.run_script('install.sh', enable_works=False)
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn('not running yet', done.stdout)
        self.assertIn(f'gnome-extensions enable {UUID}', done.stdout)
        self.assertNotIn('complete', done.stdout)

    def test_reload_installs_and_mentions_the_restart(self):
        done = self.run_script('reload.sh')
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertTrue(os.path.exists(f'{self.target}/extension.js'))
        self.assertIn('Restart GNOME Shell', done.stdout)


@unittest.skipUnless(os.environ.get('OPENROUTER_API_KEY'), 'needs OPENROUTER_API_KEY')
class Live(Base):
    fake = False

    def test_real_free_model(self):
        self.save_key('openrouter', os.environ['OPENROUTER_API_KEY'])
        shell.setting('active-provider', 'openrouter')
        started = time.time()
        self.correct('Hi team, I have did the changes yesterday but it dont work on staging. '
                     'Can you please tell what is the issue is?', timeout=65)
        print(f'\n{time.time() - started:.1f}s: {self.status()}', flush=True)
        shell.screenshot('live')
        entry = self.history()[0]
        print(json.dumps(entry, indent=1, ensure_ascii=False), flush=True)
        self.assertTrue(entry['notes']['mistakes'])
        models = shell.js_async('T.ext._grammarService.provider.fetchModels()', timeout=20)
        print(len(models), 'free models', flush=True)
        self.assertTrue(models)
        shell.js_async(f'T.ext._grammarService.provider.testKey({json.dumps(os.environ["OPENROUTER_API_KEY"])})', timeout=20)


if __name__ == '__main__':
    unittest.main(verbosity=2, testRunner=unittest.TextTestRunner(stream=sys.stdout, verbosity=2))
