// Usage: npm i --no-save jsdom && node scripts/agent32-dom-check.mjs
// Renders the real ContextMenuHost + Dropdown in jsdom and drives them (no layout, so geometry is not exercised).
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
const w = dom.window;
const def = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
def('window', w); def('document', w.document); def('navigator', w.navigator);
for (const k of ['HTMLElement', 'Element', 'Node', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'Event', 'KeyboardEvent', 'MouseEvent', 'HTMLInputElement', 'HTMLButtonElement', 'DOMRect', 'localStorage'])
  if (w[k] !== undefined) def(k, w[k]);
w.ResizeObserver = globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
w.HTMLElement.prototype.scrollIntoView = () => {};

const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
let fail = 0;
const ok = (n, c) => { if (!c) fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { ContextMenuHost } = await server.ssrLoadModule('/src/ui/ContextMenu.tsx');
  const store = await server.ssrLoadModule('/src/ui/menuStore.ts');
  const { Dropdown } = await server.ssrLoadModule('/src/ui/Select.tsx');
  const h = React.createElement;
  const root = createRoot(document.getElementById('root'));
  const act = React.act;
  let picked = '';
  await act(async () => root.render(h(React.Fragment, null, h(ContextMenuHost), h(Dropdown, { value: 'b', 'aria-label': 'dd', onChange: (e) => { picked = e.target.value; } }, h('option', { value: 'a' }, 'Alpha'), h('option', { value: 'b' }, 'Beta')))));

  const items = [
    { id: 'o', label: '&Open', icon: 'folder-open', shortcut: 'Ctrl+O' },
    { id: 's1', label: '', separator: true },
    { id: 's2', label: '', separator: true },
    { id: 'r', label: 'Recent', submenu: [{ id: 'r1', label: 'First' }, { id: 'r2', label: 'Second' }] },
    { id: 'x', label: 'Radio A', radio: true, checked: true },
    { id: 'c', label: 'Check', checked: true },
    { id: 'd', label: 'Delete…', danger: true },
    { id: 'e', label: 'Empty', submenu: [] },
    { id: 'z', label: '', separator: true },
  ];
  await act(async () => store.showContextMenu({ clientX: 10, clientY: 10 }, items));
  ok('menu renders with role=menu', !!document.querySelector('.menu[role=menu]'));
  ok('separators collapsed, empty submenu dropped, trailing separator removed', document.querySelectorAll('.menu-item').length === 6 - 1 + 0 && document.querySelectorAll('.menu-sep').length === 1);
  ok('radio + checkbox roles', !!document.querySelector('[role=menuitemradio][aria-checked=true]') && !!document.querySelector('[role=menuitemcheckbox][aria-checked=true]'));
  ok('shortcut shown, icon slot present', !!document.querySelector('.mi-shortcut') && document.querySelectorAll('.mi-slot').length === document.querySelectorAll('.menu-item').length);
  ok('verb icon guessed for “Delete…”', document.querySelector('[data-danger=true] .mi-slot svg') !== null);
  const recent = [...document.querySelectorAll('.menu-item')].find((e) => e.textContent.includes('Recent'));
  await act(async () => { recent.dispatchEvent(new w.MouseEvent('pointerover', { bubbles: true, clientX: 12, clientY: 40 })); await sleep(200); });
  ok('submenu opens after hover delay as a sibling panel', !!document.querySelector('.menu[data-depth="1"]') && !document.querySelector('.menu .menu'));
  const menu = document.querySelector('.menu[data-depth="1"]');
  await act(async () => { menu.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  ok('Esc closes only the submenu', !document.querySelector('.menu[data-depth="1"]') && !!document.querySelector('.menu[data-depth="0"]'));
  const top = document.querySelector('.menu[data-depth="0"]');
  await act(async () => { top.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'o', bubbles: true })); });
  ok('single-key mnemonic activates (menu closes)', !document.querySelector('.menu'));

  const btn = document.querySelector('button[role=combobox]');
  ok('Dropdown shows the selected label', btn.textContent.includes('Beta'));
  await act(async () => btn.click());
  ok('Dropdown opens a radio menu', document.querySelectorAll('[role=menuitemradio]').length === 2);
  const alpha = [...document.querySelectorAll('.menu-item')].find((e) => e.textContent.includes('Alpha'));
  await act(async () => alpha.click());
  ok('choosing an option calls onChange with e.target.value', picked === 'a');
} catch (e) { console.error(e); fail++; }
await server.close();
console.log(fail ? `${fail} FAILED` : 'ALL PASS');
process.exit(fail ? 1 : 0);
