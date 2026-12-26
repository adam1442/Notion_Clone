// Keeps one browser open; POST a JS snippet to :4800 and it runs with `page` and `shot(name)`.
import http from 'node:http';
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PW_DIR ?? '/tmp/pw/x.js')('playwright');
const OUT = process.env.OUT;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const shot = (name, opts = {}) => page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 78, ...opts });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const AsyncFn = Object.getPrototypeOf(async () => {}).constructor;
http.createServer(async (req, res) => {
  let code = ''; for await (const c of req) code += c;
  try { res.end(String(await new AsyncFn('page', 'shot', 'sleep', 'errors', code)(page, shot, sleep, errors) ?? 'ok')); }
  catch (e) { res.end('ERR ' + e.message); }
}).listen(4800);
