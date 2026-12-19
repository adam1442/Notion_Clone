import { shortcutOf } from '@/actions/registry';
import type { Breakpoint } from './breakpoints';
import { currentCaps } from './state';

/** Visual states, see docs/DEBUGGER_UI.md. `valid` = enabled, no session; `unverified` only exists while a session runs. */
export type BpState = 'valid' | 'verified' | 'unverified' | 'disabled' | 'conditional' | 'log' | 'muted';
export interface BpView { state: BpState; cls: string; tip: string; tint: boolean }

export function bpState(b: Breakpoint, muted: boolean, session: boolean): BpState {
  if (muted) return 'muted';
  if (!b.enabled) return 'disabled';
  if (session && !b.verified) return 'unverified';
  if (b.logMessage !== undefined) return 'log';
  if (b.condition || b.hitCondition) return 'conditional';
  return session ? 'verified' : 'valid';
}
const fileName = (p: string): string => p.replace(/\\/g, '/').split('/').pop() ?? p;

export function describeBreakpoint(b: Breakpoint, muted: boolean, session: boolean): BpView {
  const state = bpState(b, muted, session);
  const where = `${fileName(b.path)}:${b.line}`; const key = shortcutOf('debug.toggleBreakpoint');
  const toggle = key ? ` (${key} to toggle)` : '';
  const head: Record<BpState, string> = {
    valid: `Breakpoint at ${where}${toggle}`,
    verified: `Breakpoint at ${where} — bound by the debugger${toggle}`,
    unverified: `Unverified breakpoint at ${where}`,
    disabled: `Disabled breakpoint at ${where}${toggle}`,
    conditional: `Conditional breakpoint at ${where}${toggle}`,
    log: `Log point at ${where}${toggle}`,
    muted: `Breakpoint at ${where} — all breakpoints are muted`,
  };
  const lines = [`**${head[state]}**`];
  if (state === 'unverified') lines.push(b.message || 'The debugger has not bound this breakpoint (the module is not loaded yet, or there is no executable code at this line).');
  if (b.requestedLine && b.requestedLine !== b.line) lines.push(`Moved by the debugger from line ${b.requestedLine} to line ${b.line}.`);
  if (b.condition) lines.push(`Condition: \`${b.condition}\``);
  if (b.hitCondition) lines.push(`Hit count: \`${b.hitCondition}\``);
  if (b.logMessage !== undefined) lines.push(`Log point (does not stop): "${b.logMessage}"`);
  const caps = currentCaps();
  if (b.logMessage !== undefined && Object.keys(caps).length && caps.supportsLogPoints !== true) lines.push('**Not set:** this adapter does not support log points.');
  if (state !== 'unverified' && b.message) lines.push(b.message);
  return { state, cls: `debug-bp debug-bp-${state}`, tip: lines.join('\n\n'), tint: state === 'valid' || state === 'verified' || state === 'conditional' };
}

/** "#rrggbb" or "#rgb" → [r, g, b]. */
export function hexToRgb(hex: string | undefined): [number, number, number] | undefined {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((hex ?? '').trim()); if (!m) return undefined;
  const h = m[1]!.length === 3 ? m[1]!.split('').map((c) => c + c).join('') : m[1]!;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
