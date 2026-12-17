// Smoke test (not part of the build). Requires: npm i --no-save jsdom. Run: node scripts/smoke-ui.mjs
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
const w = dom.window;
const def = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
def('window', w); def('document', w.document); def('navigator', w.navigator);
for (const k of ['HTMLElement','Element','Node','MutationObserver','getComputedStyle','requestAnimationFrame','cancelAnimationFrame','localStorage','sessionStorage','Event','KeyboardEvent','MouseEvent','CustomEvent','DOMParser','HTMLInputElement','HTMLTextAreaElement','HTMLSelectElement','Blob','File','URL','FocusEvent','PointerEvent','InputEvent','DragEvent']) if (w[k]) def(k, w[k]);
w.ResizeObserver = globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
w.matchMedia = globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
w.HTMLElement.prototype.scrollIntoView = function () {};
w.URL.createObjectURL = () => 'blob:x';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const errors = [];
w.addEventListener('error', (e) => errors.push('window.error ' + e.message));
process.on('unhandledRejection', (e) => errors.push('unhandledRejection ' + (e?.stack ?? e)));
const origErr = console.error; console.error = (...a) => { errors.push('console.error ' + a.map(String).join(' ').slice(0, 300)); };

const root = path.resolve('.');
const vite = await createServer({ root, configFile: false, appType: 'custom', logLevel: 'error', plugins: [react()], resolve: { alias: { '@': path.resolve(root, 'src') } }, server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } });
const load = (p) => vite.ssrLoadModule(p);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { createElement } = await import('react');
const { createRoot } = await import('react-dom/client');
const { act } = await import('react');
const App = (await load('/src/app/App.tsx')).default;
const reg = await load('/src/actions/registry.ts');
const st = await load('/src/state/settings.store.ts');
const wsm = await load('/src/state/workspace.store.ts');
const sreg = await load('/src/features/settings/registry.ts');
const q = (s) => document.querySelector(s);
const qa = (s) => Array.from(document.querySelectorAll(s));
const click = async (el) => { await act(async () => { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); }); await sleep(50); };
const typeInto = async (el, value) => {
  const proto = el.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
  await act(async () => { el.dispatchEvent(new w.Event('input', { bubbles: true })); });
  await sleep(50);
};
const ok = (name, cond, extra = '') => console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`);

const rootEl = createRoot(document.getElementById('root'));
await act(async () => { rootEl.render(createElement(App)); });
await sleep(2500);
ok('welcome screen shown', !!q('.wl-root'), q('.wl-root') ? '' : document.body.innerHTML.slice(0, 300));
ok('welcome buttons', document.body.textContent.includes('New Solution') && document.body.textContent.includes('Open demo workspace'));

const ra = await load('/src/features/resources/resourceActions.ts'); const mon = await load('/src/features/resources/monitor.ts'); await mon.sampleNow();
// ---- memory
const r = await ra.freeMemory(); console.log('free memory:', r.summary);
console.log('memory widget text:', qa('.statusbar .status-item').map((e) => e.textContent).filter((t) => /MB/.test(t)).join(','));
// ---- new solution
await act(async () => { await reg.executeAction('file.newSolution'); });
await sleep(1500);
ok('new solution dialog', !!q('.ns-root'), `templates=${qa('.ns-list [role=option]').length}`);
console.log('  plan:', q('.ns-plan')?.textContent, '| fw options:', qa('.ns-form select option').map((o) => o.textContent).join(', '));
const create = qa('button').find((b) => b.textContent === 'Create');
console.log('  create disabled?', create?.disabled, q('.ns-form .st-error')?.textContent ?? '');
await click(create);
await sleep(4000);
console.log('  steps:', qa('.ns-steps li').map((l) => l.textContent).join(' | '));
const ws = wsm.useWorkspace.getState();
ok('workspace opened', ws.kind !== 'none', `${ws.kind} ${ws.entryFile}`);
ok('slnx created', /\.slnx$/.test(ws.entryFile ?? ''));
await sleep(800);
console.log('after-create body has Explorer?', document.body.textContent.includes('MySolution'));
console.log('errors:', errors.length); for (const e of errors.slice(0, 12)) console.log('  ', e);
await vite.close(); process.exit(0);
