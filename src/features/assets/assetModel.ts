import { fileIndex } from '@/features/project/fileIndex';
import { MsbuildXmlEditor, type ItemInfo } from '@/features/project/msbuildxml/editor';
import { readFileTextSafe } from '@/features/project/msbuildxml/io';
import { isUnder, relative } from '@/platform/path';
import { platform } from '@/app/services';
import { FONT_EXTS, IMAGE_EXTS } from './imageInfo';

export type AssetKind = 'image' | 'svg' | 'font' | 'other';
export type BuildAction = 'Resource' | 'Content' | 'EmbeddedResource' | 'None' | 'Page' | 'Other' | 'Excluded';
export type Coverage = 'explicit' | 'glob' | 'default' | 'none';

export interface AssetItem {
  path: string;
  /** Relative to the project directory, forward slashes. */
  rel: string;
  name: string;
  ext: string;
  kind: AssetKind;
  size: number;
  mtimeMs: number;
  action: BuildAction;
  coverage: Coverage;
  copy?: string;
}

export const ASSET_TYPES = ['Resource', 'Content', 'EmbeddedResource', 'None', 'Page', 'SplashScreen', 'ApplicationDefinition'] as const;
const KNOWN_ACTIONS = new Set<string>(['Resource', 'Content', 'EmbeddedResource', 'None']);

export const kindOf = (ext: string): AssetKind => (ext === 'svg' ? 'svg' : (IMAGE_EXTS as readonly string[]).includes(ext) ? 'image' : (FONT_EXTS as readonly string[]).includes(ext) ? 'font' : 'other');

/** MSBuild glob (`Images\**`, `*.png`) → RegExp on forward-slash relative paths. */
export function msbuildGlob(g: string): RegExp {
  const s = g.replace(/\\/g, '/').replace(/^\.\//, '');
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '*') {
      if (s[i + 1] === '*') { out += s[i + 2] === '/' ? '(?:.*/)?' : '.*'; i += s[i + 2] === '/' ? 2 : 1; } else out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else out += c.replace(/[\\^$.+()[\]{}|]/g, '\\$&');
  }
  return new RegExp(`^${out}$`, 'i');
}

const specs = (it: ItemInfo): string[] => it.value.split(';').map((v) => v.trim()).filter(Boolean);

/** Effective build action of one file from the explicit item lines (SDK default: everything else is `None`). */
export function resolveAction(items: readonly ItemInfo[], rel: string, sdk: boolean): { action: BuildAction; coverage: Coverage; copy?: string } {
  let action: BuildAction = sdk ? 'None' : 'Excluded';
  let coverage: Coverage = sdk ? 'default' : 'none';
  let copy: string | undefined;
  for (const it of items) {
    if (!ASSET_TYPES.includes(it.type as (typeof ASSET_TYPES)[number]) || it.conditional) continue;
    const hit = specs(it).find((p) => msbuildGlob(p).test(rel));
    if (!hit) continue;
    const exact = hit.replace(/\\/g, '/').toLowerCase() === rel.toLowerCase();
    if (it.spec === 'Include') {
      action = KNOWN_ACTIONS.has(it.type) ? (it.type as BuildAction) : it.type === 'Page' ? 'Page' : 'Other';
      coverage = exact ? 'explicit' : 'glob';
      copy = it.meta.CopyToOutputDirectory ?? it.attrs.CopyToOutputDirectory;
    } else if (it.spec === 'Remove' && it.type === action) {
      action = sdk ? 'None' : 'Excluded';
      coverage = sdk ? 'default' : 'none';
    } else if (it.spec === 'Update') {
      copy = it.meta.CopyToOutputDirectory ?? it.attrs.CopyToOutputDirectory ?? copy;
    }
  }
  return { action, coverage, copy };
}

/** Lists images/SVG/fonts/other build items of one project (index-backed; stat only for the assets themselves). */
export async function scanAssets(projectPath: string, sdk: boolean, signal: { cancelled: boolean }): Promise<AssetItem[]> {
  const dir = projectPath.replace(/[\\/][^\\/]*$/, '');
  const text = await readFileTextSafe(projectPath);
  const items = text ? new MsbuildXmlEditor(text).items() : [];
  const fs = platform().fs;
  const out: AssetItem[] = [];
  const nested = new Set<string>();
  for (const f of fileIndex.files()) if (/\.(csproj|vbproj|fsproj)$/i.test(f)) { const d = fileIndex.absolute(f).replace(/[\\/][^\\/]*$/, ''); if (d.toLowerCase() !== dir.toLowerCase() && isUnder(dir, d)) nested.add(d); }
  let n = 0;
  for (const f of fileIndex.files()) {
    const abs = fileIndex.absolute(f);
    if (!isUnder(dir, abs)) continue;
    if ([...nested].some((d) => isUnder(d, abs))) continue;
    const ext = abs.slice(abs.lastIndexOf('.') + 1).toLowerCase();
    const rel = relative(dir, abs).replace(/\\/g, '/');
    if (/^(bin|obj)\//i.test(rel)) continue;
    const r = resolveAction(items, rel, sdk);
    const kind = kindOf(ext);
    if (kind === 'other' && !['Resource', 'Content', 'EmbeddedResource'].includes(r.action)) continue;
    if (/\.(cs|xaml|axaml|csproj|resx|user|sln)$/i.test(rel) && kind === 'other') continue;
    const st = await fs.stat(abs).catch(() => null);
    out.push({ path: abs, rel, name: rel.slice(rel.lastIndexOf('/') + 1), ext, kind, size: st?.size ?? 0, mtimeMs: st?.mtimeMs ?? 0, action: r.action, coverage: r.coverage, copy: r.copy });
    if (++n % 200 === 0) { await new Promise<void>((res) => setTimeout(res, 0)); if (signal.cancelled) return out; }
  }
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}
