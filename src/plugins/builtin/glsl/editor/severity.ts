// Turns the severity settings into the engine's `severity` map (pure).
import type { SeveritySetting } from '../engine/checker/catalog';

export const DIAGNOSTIC_GROUPS = [
  { id: 'GLSL1xxx', title: 'syntax and preprocessor' },
  { id: 'GLSL2xxx', title: 'declarations' },
  { id: 'GLSL3xxx', title: 'types' },
  { id: 'GLSL4xxx', title: 'layout and interface' },
  { id: 'GLSL5xxx', title: 'stage and version' },
  { id: 'GLSL6xxx', title: 'style and unused code' },
] as const;

const LEVELS = new Set(['error', 'warning', 'information', 'hint', 'off']);

export function parseOverrides(groups: Record<string, string | undefined>, entries: readonly string[]): Record<string, SeveritySetting> {
  const out: Record<string, SeveritySetting> = {};
  for (const [key, value] of Object.entries(groups)) if (value && LEVELS.has(value)) out[key] = value as SeveritySetting;
  for (const entry of entries) {
    const match = /^\s*(GLSL[0-9x]{4})\s*=\s*([a-z]+)\s*$/.exec(entry);
    if (match && LEVELS.has(match[2])) out[match[1]] = match[2] as SeveritySetting;
  }
  return out;
}
