/**
 * Icon registry: every SVG under `src/assets/icons/` (JetBrains "expui" set in `rider/`, generated extras in `custom/`)
 * is bundled as raw text and exposed as one `<symbol>` sprite per theme variant (light / dark).
 *
 * Keys are `Group/Name` (e.g. `Common/Close`, `ProjectModel/Folder`) or `custom/Name`. Components reference icons with
 * `<use href="#ki-<key with / replaced by ->">`.
 */
const RAW = import.meta.glob('/src/assets/icons/**/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export type IconVariant = 'light' | 'dark';
interface Entry { light?: string; dark?: string; viewBox: string }

const ENTRIES = new Map<string, Entry>();
for (const [file, raw] of Object.entries(RAW)) {
  const m = /\/icons\/(rider|custom)\/(.+?)(_dark)?\.svg$/.exec(file);
  const body = /<svg[^>]*?viewBox="([^"]+)"[^>]*>([\s\S]*)<\/svg>/.exec(raw);
  if (!m || !body) continue;
  const key = m[1] === 'custom' ? `custom/${m[2]}` : m[2];
  const entry = ENTRIES.get(key) ?? { viewBox: body[1] };
  entry[m[3] ? 'dark' : 'light'] = body[2].trim();
  ENTRIES.set(key, entry);
}

export const hasIcon = (key: string): boolean => ENTRIES.has(key);
export const iconSymbolId = (key: string): string => `ki-${key.replace(/\//g, '-')}`;
export const iconKeys = (): string[] => [...ENTRIES.keys()];

const HEX = /#([0-9a-f]{6})\b/gi;

/** `colorMap` keys / values are `#RRGGBB`; matching is case-insensitive. Used by the theme's `icons.colorMap`. */
export function buildSprite(variant: IconVariant, colorMap: Record<string, string> = {}): string {
  const map = new Map(Object.entries(colorMap).map(([from, to]) => [from.replace('#', '').toLowerCase(), to] as const));
  const recolor = (svg: string): string => (map.size ? svg.replace(HEX, (all, hex: string) => map.get(hex.toLowerCase()) ?? all) : svg);
  let out = '';
  for (const [key, e] of ENTRIES) {
    const inner = e[variant] ?? e[variant === 'dark' ? 'light' : 'dark'];
    if (inner) out += `<symbol id="${iconSymbolId(key)}" viewBox="${e.viewBox}">${recolor(inner)}</symbol>`;
  }
  return out;
}
