import type { Permission, PluginRecord } from '@/plugins';
import { S } from './strings';

/* ------------------------------------------------------------------------------------ icon fallback */

/** First letters of up to two words (code-point safe, so Persian and emoji names work). */
export function initials(name: string): string {
  const words = name.trim().split(/[\s._-]+/u).filter(Boolean);
  if (words.length === 0) return '?';
  const first = (w: string): string => Array.from(w)[0] ?? '';
  const letters = words.length === 1 ? Array.from(words[0]).slice(0, 2).join('') : first(words[0]) + first(words[1]);
  return letters.toLocaleUpperCase();
}

/** FNV-1a: tiny, stable across runs and platforms. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export const TILE_SATURATION = 45;
export const TILE_LIGHTNESS = 32;

/** Deterministic tile colour for an id. White text on it keeps ≥ 4.5:1 for every hue (tested). */
export function tileColor(id: string): { hue: number; background: string; color: string } {
  const hue = hashString(id) % 360;
  return { hue, background: `hsl(${hue} ${TILE_SATURATION}% ${TILE_LIGHTNESS}%)`, color: '#ffffff' };
}

/* ----------------------------------------------------------------------------------------- badges */

export type BadgeTone = 'neutral' | 'info' | 'warn' | 'error';
export interface Badge {
  id: string;
  label: string;
  tone: BadgeTone;
}

export function badgesFor(p: PluginRecord, hasUpdate: boolean): Badge[] {
  const out: Badge[] = [];
  if (p.manifest.kind === 'builtin') out.push({ id: 'builtin', label: S.badges.builtin, tone: 'neutral' });
  if (p.manifest.preview) out.push({ id: 'preview', label: S.badges.preview, tone: 'info' });
  if (hasUpdate) out.push({ id: 'update', label: S.badges.update, tone: 'info' });
  if (p.status === 'error') out.push({ id: 'error', label: S.badges.error, tone: 'error' });
  if (p.status === 'incompatible') out.push({ id: 'incompatible', label: S.badges.incompatible, tone: 'error' });
  if (p.status === 'blocked') out.push({ id: 'blocked', label: S.badges.blocked, tone: 'warn' });
  if (p.requiresReload) out.push({ id: 'reload', label: S.badges.reload, tone: 'warn' });
  if (!p.enabled) out.push({ id: 'disabled', label: S.badges.disabled, tone: 'neutral' });
  return out;
}

/** Core built-ins are protected: the safe-mode set cannot be turned off. */
export const isLocked = (p: PluginRecord): boolean => p.manifest.kind === 'builtin' && p.manifest.core;

/* ------------------------------------------------------------------------------------ permissions */

const PERMISSION_TEXT: Record<Permission, string> = {
  'workspace.read': 'Read files in the open workspace (only if the workspace is trusted).',
  'workspace.write': 'Change files in the open workspace.',
  'process.spawn': 'Start programs on your computer.',
  'network.registry': 'Talk to the plugin marketplace.',
  'ui.statusBar': 'Show items in the status bar.',
  'editor.language': 'Read open documents and provide language features (completion, hover, diagnostics…).',
  'editor.commands': 'Register its own commands.',
};

export const permissionText = (p: Permission): string => PERMISSION_TEXT[p] ?? p;
/** Permissions that can touch your files or run programs are highlighted in the review dialog. */
export const isSensitivePermission = (p: Permission): boolean => p === 'workspace.write' || p === 'process.spawn';

/* ------------------------------------------------------------------------------------- formatting */

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

export function formatDate(ms: number | undefined): string {
  if (!ms) return '—';
  const d = new Date(ms);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const formatMs = (ms: number | undefined): string => (ms === undefined ? '—' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`);

export function statusLabel(p: PluginRecord): string {
  switch (p.status) {
    case 'active':
      return 'Active';
    case 'activating':
      return 'Activating…';
    case 'deactivating':
      return 'Deactivating…';
    case 'enabled-inactive':
      return 'Enabled, not yet activated (lazy)';
    case 'disabled':
      return 'Disabled';
    case 'incompatible':
      return 'Incompatible with this version of the IDE';
    case 'blocked':
      return 'Blocked';
    case 'error':
      return 'Error';
    default:
      return 'Loading';
  }
}
