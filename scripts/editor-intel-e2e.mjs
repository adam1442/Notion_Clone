// Usage: PW_DIR=/path/with/playwright-core [LD_LIBRARY_PATH=...] node scripts/editor-intel-e2e.mjs
// Drives REAL Monaco in headless Chromium (real keyboard + mouse) against tools/e2e/intel.html. The language server is the
// protocol emulation in tools/e2e/fakeRoslyn.ts — everything between the keyboard and the server is the production code.
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const { chromium } = createRequire(`${process.env.PW_DIR ?? process.cwd()}/`)('playwright-core');
const server = await createServer({ server: { port: 5199, strictPort: true }, logLevel: 'error', optimizeDeps: { exclude: ['monaco-editor'] } }) // one Monaco copy: core.ts imports contributions by relative path;
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://localhost:5199/tools/e2e/intel.html');
await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });

let pass = 0, fail = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `\n   got : ${JSON.stringify(got)}\n   want: ${JSON.stringify(want)}`}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const doc = (s) => page.evaluate((x) => window.__kk.setDoc(x), s);
const st = () => page.evaluate(() => window.__kk.state());
const caretMarked = async () => { const s = await st(); const lines = s.text.split('\n'); lines[s.line - 1] = lines[s.line - 1].slice(0, s.col - 1) + '|' + lines[s.line - 1].slice(s.col - 1); return lines.join('\n'); };
const latency = (ms) => page.evaluate((x) => { window.__kk.latency = x; }, ms);
const setting = (k, v) => page.evaluate(([a, b]) => window.__kk.setSetting(a, b), [k, v]);
const calls = (m) => page.evaluate((x) => window.__kk.calls.filter((c) => c.method === x).length, m);
const focusedLabel = () => page.evaluate(() => document.querySelector('.suggest-widget .monaco-list-row.focused .label-name')?.textContent ?? document.querySelector('.suggest-widget .monaco-list-row.focused')?.textContent ?? null);
async function suggest(typed, wantLabel, settle = 350) {
  await page.keyboard.type(typed, { delay: 25 });
  try { await page.waitForSelector('.suggest-widget.visible', { timeout: 5000 }); } catch (e) {
    console.log('DIAG', JSON.stringify({ errors, calls: await page.evaluate(() => window.__kk.calls), state: await st(), widgets: await page.evaluate(() => [...document.querySelectorAll('.suggest-widget')].map((w) => w.className)) }));
    throw e;
  }
  for (let i = 0; i < 40; i++) { const l = await focusedLabel(); if (l && l.includes(wantLabel)) break; await sleep(50); }
  check(`  focused suggestion contains "${wantLabel}"`, ((await focusedLabel()) ?? '').includes(wantLabel), true);
  await sleep(settle);
}
const accept = async (how) => {
  if (how === 'enter') await page.keyboard.press('Enter');
  else if (how === 'tab') await page.keyboard.press('Tab');
  else await page.locator('.suggest-widget .monaco-list-row.focused').click();
  await sleep(700);
};

const WPF = 'using System.Windows;\n\nnamespace ExampleApp;\n\npublic partial class App : Application\n{\n    |\n}\n';
const OVERRIDE_OK = 'using System.Windows;\n\nnamespace ExampleApp;\n\npublic partial class App : Application\n{\n    protected override void OnStartup(StartupEventArgs e)\n    {\n        base.OnStartup(e);\n        |\n    }\n}\n';
const BODY = (inner) => `class A\n{\n    void M()\n    {\n        ${inner}\n    }\n}\n`;

// ===== P0: override completion (the reported bug) =====
for (const how of ['enter', 'tab', 'mouse']) {
  console.log(`# override ons → OnStartup via ${how} (resolve already done)`);
  await latency(0); await doc(WPF); await suggest('override ons', 'OnStartup'); await accept(how);
  check(`  ${how}: full method inserted, nothing else touched, caret on body line`, await caretMarked(), OVERRIDE_OK);
  check(`  ${how}: base.OnStartup(e); exactly once`, ((await st()).text.match(/base\.OnStartup/g) ?? []).length, 1);
  await page.keyboard.press('Control+z'); await sleep(150);
  check(`  ${how}: ONE undo restores "override ons"`, (await st()).text, WPF.replace('|', 'override ons'));
}
for (const how of ['enter', 'tab', 'mouse']) {
  console.log(`# override ons → OnStartup via ${how} BEFORE resolve finished (fallback path)`);
  await latency(500); await doc(WPF); await suggest('override ons', 'OnStartup', 0); await accept(how); await sleep(900);
  check(`  ${how}/slow: full method inserted`, await caretMarked(), OVERRIDE_OK);
  await page.keyboard.press('Control+z'); await sleep(150);
  const u1 = (await st()).text; await page.keyboard.press('Control+z'); await sleep(150);
  console.log(`  info: slow path undo steps → after 1st undo equals typed state: ${u1 === WPF.replace('|', 'override ons')}`);
}
await latency(0);
console.log('# override with an existing import of nothing else: partially typed "override" only, Ctrl+Space');
await doc(WPF); await page.keyboard.type('override ', { delay: 25 }); await page.keyboard.press('Control+Space'); await page.waitForSelector('.suggest-widget.visible'); await sleep(400);
await page.keyboard.press('Enter'); await sleep(700);
check('  empty-word override accept inserts first override once', ((await st()).text.match(/protected override void On\w+\(/g) ?? []).length, 1);

// ===== P0: automatic parentheses / semicolon =====
const method = async (name, inner, typed, label, expected, how = 'enter') => {
  console.log(`# ${name}`);
  await doc(BODY(inner)); await suggest(typed, label); await accept(how);
  check(`  ${name}`, await caretMarked(), BODY(expected));
};
await method('method with params → (|);', '|', 'CreateWi', 'CreateWindow', 'CreateWindow(|);');
await method('parameterless standalone → ();|', '|', 'InitializeCom', 'InitializeComponent', 'InitializeComponent();|');
await method('optional-only → ();|', '|', 'Tic', 'Tick', 'Tick();|');
await method('overloaded → inside', '|', 'Sho', 'Show', 'Show(|);');
await method('inside expression: no semicolon', 'var t = |', 'GetTi', 'GetTitle', 'var t = GetTitle()|');
await method('as call argument: no semicolon', 'Foo(|)', 'Refre', 'Refresh', 'Foo(Refresh()|)');
await method('after return: no semicolon', 'return |', 'GetTi', 'GetTitle', 'return GetTitle()|');
await method('if condition: no semicolon', 'if (|)', 'GetTi', 'GetTitle', 'if (GetTitle()|)');
await method('existing parentheses reused', '|();', 'Refre', 'Refresh', 'Refresh|();');
await method('mouse accept = same result', '|', 'CreateWi', 'CreateWindow', 'CreateWindow(|);', 'mouse');
await method('tab accept = same result', '|', 'CreateWi', 'CreateWindow', 'CreateWindow(|);', 'tab');
console.log('# accepted before resolve → fallback gives the same text');
await latency(500); await doc(BODY('|')); await suggest('CreateWi', 'CreateWindow', 0); await accept('enter'); await sleep(900);
check('  fallback: CreateWindow(|);', await caretMarked(), BODY('CreateWindow(|);')); await latency(0);
console.log('# undo after parens completion');
await doc(BODY('|')); await suggest('InitializeCom', 'InitializeComponent'); await accept('enter'); await page.keyboard.press('Control+z'); await sleep(150);
check('  one undo → typed word only', (await st()).text, BODY('InitializeCom'));

// ===== P1: generics =====
await method('generic type → List<|>', '|', 'Lis', 'List', 'List<|>');
await method('new Dictionary → <|>()', 'var d = new |', 'Dictio', 'Dictionary', 'var d = new Dictionary<|>()');
await method('non-generic type → no brackets', '|', 'StringBui', 'StringBuilder', 'StringBuilder|');
await method('generic method needing explicit T', 'var s = sp.|', 'GetRequiredSe', 'GetRequiredService', 'var s = sp.GetRequiredService<|>()');
await method('generic method inferred → no <>', 'var s = xs.|', 'Selec', 'Select', 'var s = xs.Select(|)');
await method('property → plain', '|', 'Coun', 'Count', 'Count|');

// ===== settings switch features off =====
await setting('autoParens', false); await method('autoParens=false → plain name', '|', 'CreateWi', 'CreateWindow', 'CreateWindow|'); await setting('autoParens', true);
await setting('autoSemicolon', false); await method('autoSemicolon=false → no ;', '|', 'CreateWi', 'CreateWindow', 'CreateWindow(|)'); await setting('autoSemicolon', true);
await setting('autoGenerics', false); await method('autoGenerics=false → no <>', '|', 'Lis', 'List', 'List|'); await setting('autoGenerics', true);

// ===== Smart Enter =====
const enterCase = async (name, src, want) => { console.log(`# ${name}`); await doc(src); await page.keyboard.press('Enter'); await sleep(150); check(`  ${name}`, await caretMarked(), want); };
await enterCase('Enter after { on header line', 'public class MainWindow {|\n', 'public class MainWindow\n{\n    |\n}\n');
await enterCase('Enter after { with closer present', 'public class MainWindow {|\n}\n', 'public class MainWindow\n{\n    |\n}\n');
await enterCase('Enter between empty braces', 'class A\n{|}\n', 'class A\n{\n    |\n}\n');
await enterCase('nested method', 'class A\n{\n    void M() {|\n    }\n}\n', 'class A\n{\n    void M()\n    {\n        |\n    }\n}\n');
await enterCase('initializer stays default (no restructure)', 'var x = new Foo {|}\n', 'var x = new Foo {\n    |\n}\n');
await enterCase('plain Enter keeps indentation', 'class A\n{\n    int x;|\n}\n', 'class A\n{\n    int x;\n    |\n}\n');
await setting('smartEnter', false);
await enterCase('smartEnter=false → default behaviour', 'public class MainWindow {|\n}\n', 'public class MainWindow {\n    |\n}\n');
await setting('smartEnter', true);
console.log('# undo after Smart Enter');
await doc('public class MainWindow {|\n'); await page.keyboard.press('Enter'); await sleep(100); await page.keyboard.press('Control+z'); await sleep(150);
check('  one undo reverts the whole restructure', (await st()).text, 'public class MainWindow {\n');

// ===== format on semicolon =====
console.log('# on-type formatting on ;');
await page.evaluate(() => { window.__kk.onType['var result=CalculateValue( 10,20 );'] = 'var result = CalculateValue(10, 20);'; window.__kk.onType['base.OnStartup( e );'] = 'base.OnStartup(e);'; });
const before = await calls('textDocument/onTypeFormatting');
await doc(BODY('var result=CalculateValue( 10,20 )|')); await page.keyboard.type(';', { delay: 30 }); await sleep(500);
check('  statement formatted, caret stays at end of statement', await caretMarked(), BODY('var result = CalculateValue(10, 20);|'));
check('  exactly one request for the keystroke', (await calls('textDocument/onTypeFormatting')) - before, 1);
await doc(BODY('base.OnStartup( e )|')); await page.keyboard.type(';', { delay: 30 }); await sleep(500);
check('  base.OnStartup( e ); → base.OnStartup(e);', await caretMarked(), BODY('base.OnStartup(e);|'));
const b2 = await calls('textDocument/onTypeFormatting');
await doc(BODY('for (int i = 0|)')); await page.keyboard.type(';', { delay: 30 }); await sleep(300);
check('  `;` inside for-header sends no request', (await calls('textDocument/onTypeFormatting')) - b2, 0);
await doc(BODY('var s = "a|"')); await page.keyboard.type(';', { delay: 30 }); await sleep(300);
check('  `;` inside a string sends no request', (await calls('textDocument/onTypeFormatting')) - b2, 0);
await page.evaluate(() => window.__kk.ed.trigger('kk', 'paste', { text: ';', pasteOnNewLine: false, multicursorText: null, mode: null }));
await sleep(300);
check('  pasted `;` does not trigger formatting', (await calls('textDocument/onTypeFormatting')) - b2, 0);
await setting('formatOnSemicolon', false);
const b3 = await calls('textDocument/onTypeFormatting');
await doc(BODY('var result=CalculateValue( 10,20 )|')); await page.keyboard.type(';', { delay: 30 }); await sleep(400);
check('  formatOnSemicolon=false → no request, text untouched', [(await calls('textDocument/onTypeFormatting')) - b3, (await st()).text], [0, BODY('var result=CalculateValue( 10,20 );')]);
await setting('formatOnSemicolon', true);

// ===== delimiters =====
console.log('# delimiters');
await doc(BODY('|')); await page.keyboard.type('Foo(', { delay: 25 }); check('  ( auto-closes', await caretMarked(), BODY('Foo(|)'));
await page.keyboard.type(')', { delay: 25 }); check('  typing ) moves over existing )', await caretMarked(), BODY('Foo()|'));
await doc(BODY('|')); await page.keyboard.type('Foo(', { delay: 25 }); await page.keyboard.press('Backspace'); check('  Backspace removes empty pair', await caretMarked(), BODY('Foo|'));
await doc(BODY('var s = |')); await page.keyboard.type('"', { delay: 25 }); check('  " auto-closes', await caretMarked(), BODY('var s = "|"'));
await page.keyboard.type('"', { delay: 25 }); check('  typing " moves over closing "', await caretMarked(), BODY('var s = ""|'));
await doc('class A\n{\n    public |\n}\n'); await page.keyboard.type('List<', { delay: 40 }); await sleep(100);
check('  List< pairs <>', await caretMarked(), 'class A\n{\n    public List<|>\n}\n');
await page.keyboard.type('int>', { delay: 40 }); check('  typing > moves over auto >', await caretMarked(), 'class A\n{\n    public List<int>|\n}\n');
await doc('class A\n{\n    public |\n}\n'); await page.keyboard.type('List<', { delay: 40 }); await sleep(100); await page.keyboard.press('Backspace');
check('  Backspace removes empty <>', await caretMarked(), 'class A\n{\n    public List|\n}\n');
await doc(BODY('for (int i = 0; |')); await page.keyboard.type('i<', { delay: 40 }); await sleep(100);
check('  comparison i< does not pair', (await st()).text.includes('i<>'), false);
await doc(BODY('if (|)')); await page.keyboard.type('Count<', { delay: 40 }); await sleep(100);
check('  if (Count< does not pair', (await st()).text.includes('Count<>'), false);
await doc('class A\n{\n    public |\n}\n'); await page.evaluate(() => window.__kk.ed.trigger('kk', 'paste', { text: 'List<', pasteOnNewLine: false, multicursorText: null, mode: null })); await sleep(200);
check('  pasting `List<` does not auto-pair', (await st()).text.includes('List<>'), false);
await setting('autoBraceCompletion', false);
await doc(BODY('|')); await page.keyboard.type('Foo(', { delay: 25 }); check('  autoBraceCompletion=false → no auto )', await caretMarked(), BODY('Foo(|'));
await setting('autoBraceCompletion', true);

check('no console / page errors', errors.filter((e) => !/ResizeObserver|favicon|Failed to load resource/.test(e)), []);
console.log(`\neditor-intel-e2e: ${pass} passed, ${fail} failed`);
await browser.close(); await server.close();
process.exit(fail ? 1 : 0);
