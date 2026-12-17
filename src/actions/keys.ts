/**
 * Key normalisation. Canonical stroke form: `Ctrl+Alt+Shift+<Key>` (Meta only on macOS). Chords are strokes separated by a space.
 * Matching uses `KeyboardEvent.code` (physical key) first so shortcuts keep working on a Persian/Arabic OS layout,
 * with `KeyboardEvent.key` as a fallback for keys that have no usable code.
 */
const NAMED: Record<string, string> = {
  Enter: 'Enter', NumpadEnter: 'Enter', Escape: 'Escape', Tab: 'Tab', Space: 'Space', Backspace: 'Backspace', Delete: 'Delete',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Home: 'Home', End: 'End',
  PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert', Comma: ',', Period: '.', Slash: '/', Backquote: '`',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backslash: '\\',
  NumpadAdd: 'Num+', NumpadSubtract: 'Num-', NumpadMultiply: 'Num*', NumpadDivide: 'Num/',
};

const ALIASES: Record<string, string> = {
  arrowup: 'Up', arrowdown: 'Down', arrowleft: 'Left', arrowright: 'Right', esc: 'Escape', del: 'Delete', ins: 'Insert',
  return: 'Enter', pgup: 'PageUp', pgdn: 'PageDown', pageup: 'PageUp', pagedown: 'PageDown', backquote: '`', grave: '`',
  slash: '/', backslash: '\\', plus: '=', equal: '=', equals: '=', minus: '-', comma: ',', period: '.', dot: '.',
  semicolon: ';', quote: "'", bracketleft: '[', bracketright: ']', space: 'Space', tab: 'Tab', backspace: 'Backspace',
  enter: 'Enter', home: 'Home', end: 'End', up: 'Up', down: 'Down', left: 'Left', right: 'Right', insert: 'Insert', delete: 'Delete', escape: 'Escape',
};
const MOD_ALIASES: Record<string, string> = {
  ctrl: 'Ctrl', control: 'Ctrl', alt: 'Alt', option: 'Alt', shift: 'Shift', meta: 'Meta', cmd: 'Meta', command: 'Meta', win: 'Meta', super: 'Meta',
};

export const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || '');
export const DOUBLE_SHIFT = 'DoubleShift';

export function codeToKey(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return code.slice(6);
  if (/^F\d{1,2}$/.test(code)) return code;
  return NAMED[code] ?? null;
}

function keyFromEventKey(key: string): string | null {
  if (!key || key === 'Unidentified' || key === 'Dead') return null;
  if (key.length === 1) {
    if (/[a-z0-9]/i.test(key)) return key.toUpperCase();
    return key === ' ' ? 'Space' : key;
  }
  return ALIASES[key.toLowerCase()] ?? (/^F\d{1,2}$/.test(key) ? key : null);
}

/** Keydown → `Ctrl+Alt+Shift+Key`. Returns null for pure modifier presses. */
export function eventToKey(e: KeyboardEvent): string | null {
  const k = codeToKey(e.code) ?? keyFromEventKey(e.key);
  if (!k) return null;
  const mods: string[] = [];
  if (e.ctrlKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey && IS_MAC) mods.push('Meta');
  return [...mods, k].join('+');
}

export function normalizeStroke(stroke: string): string {
  const parts = stroke.trim().split('+');
  // `Ctrl++` → trailing empty parts mean the key is "+"
  while (parts.length > 1 && parts[parts.length - 1] === '') {
    parts.pop();
    parts[parts.length - 1] = 'Plus';
  }
  const mods = new Set<string>();
  let key = '';
  for (const p of parts) {
    const m = MOD_ALIASES[p.toLowerCase()];
    if (m && p !== parts[parts.length - 1]) mods.add(m);
    else if (m && parts.length === 1) key = m;
    else key = ALIASES[p.toLowerCase()] ?? (p.length === 1 ? p.toUpperCase() : /^f\d+$/i.test(p) ? p.toUpperCase() : p);
  }
  if (!IS_MAC) mods.delete('Meta');
  const order = ['Ctrl', 'Alt', 'Shift', 'Meta'].filter((m) => mods.has(m));
  return [...order, key].join('+');
}

export function normalizeBinding(binding: string): string {
  if (binding === DOUBLE_SHIFT || binding === 'Shift Shift') return DOUBLE_SHIFT;
  return binding.trim().split(/\s+/).map(normalizeStroke).join(' ');
}

const DISPLAY: Record<string, string> = { '`': 'Backquote', Num: 'Num' };

/** Human label: `Ctrl+K, Ctrl+C`; double shift as `Shift Shift`. */
export function formatKeybinding(binding: string): string {
  if (binding === DOUBLE_SHIFT) return 'Shift Shift';
  return binding
    .split(/\s+/)
    .map((s) => s.split('+').map((p) => DISPLAY[p] ?? p).join('+'))
    .join(', ');
}

export function hasCommandModifier(key: string): boolean {
  return /(^|\+)(Ctrl|Alt|Meta)\+/.test(key) || /^F\d{1,2}$/.test(key.split('+').pop() ?? '');
}
