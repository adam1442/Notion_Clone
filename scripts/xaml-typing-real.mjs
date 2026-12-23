// Runs the real-Monaco typing route (`#/dev/xaml-typing`) in headless Chromium. Needs a built `dist/index.html` and playwright-core
// installed OUTSIDE the project (see docs/XAML_TYPING.md ▸ "Real Monaco, headless"):
//   cd /tmp/pw && npm i playwright-core && PLAYWRIGHT_BROWSERS_PATH=/tmp/pw/browsers npx playwright-core install chromium-headless-shell
//   (missing shared libs on a bare Linux box: extract the Debian .debs into /tmp/pw/libs and export LD_LIBRARY_PATH)
//   PLAYWRIGHT_BROWSERS_PATH=/tmp/pw/browsers NODE_PATH=/tmp/pw/node_modules node scripts/xaml-typing-real.mjs
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(resolve('/tmp/pw/package.json'))('playwright-core');
const b = await chromium.launch({ headless: true, args: ['--no-sandbox', '--allow-file-access-from-files'] });
const p = await b.newPage({ viewport: { width: 1200, height: 900 } });
const logs = [];
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(m.type() + ': ' + m.text().slice(0, 200)); });
p.on('pageerror', (e) => logs.push('pageerror: ' + String(e).slice(0, 300)));
await p.goto(`file://${resolve('dist/index.html')}#/dev/xaml-typing`);
try { await p.waitForFunction(() => document.body.dataset.typingDone, null, { timeout: 90000 }); } catch (e) { console.log('timeout'); }
const res = await p.evaluate(() => window.__xamlTypingResults ?? null);
console.log('status', await p.evaluate(() => document.body.dataset.typingDone));
if (res) for (const r of res) console.log(r.ok ? 'PASS' : 'FAIL', r.name, r.ok ? (r.detail ? '| ' + r.detail : '') : '| ' + r.detail);
else console.log(await p.evaluate(() => document.body.innerText.slice(0, 800)));
console.log(logs.slice(0, 8).join('\n'));
await b.close();
process.exit(res && res.every((r) => r.ok) ? 0 : 1);
