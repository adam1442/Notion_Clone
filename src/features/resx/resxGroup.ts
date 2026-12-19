import { platform } from '@/app/services';
import { basename, dirname, join } from '@/platform/path';
import { isCultureName } from './keys';

/** A culture group: `Strings.resx` + `Strings.fa.resx` + `Strings.en-US.resx` … */
export interface GroupInfo {
  name: string;
  dir: string;
  neutral: string;
  cultures: { culture: string; path: string }[];
}

const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
const encoder = new TextEncoder();

export const resxPathFor = (g: Pick<GroupInfo, 'dir' | 'name'>, culture: string): string => join(g.dir, culture ? `${g.name}.${culture}.resx` : `${g.name}.resx`);

/** Splits `Strings.fa.resx` into (`Strings`, `fa`) when the middle part looks like a culture and the neutral file exists. */
export async function discoverGroup(path: string): Promise<GroupInfo> {
  const fs = platform().fs;
  const dir = dirname(path);
  const file = basename(path, '.resx');
  let name = file;
  const m = /^(.+)\.([^.]+)$/.exec(file);
  if (m && isCultureName(m[2]) && (await fs.stat(join(dir, `${m[1]}.resx`)))) name = m[1];
  const entries = await fs.readDir(dir);
  const cultures: GroupInfo['cultures'] = [];
  const lower = name.toLowerCase();
  for (const e of entries) {
    if (e.kind !== 'file') continue;
    const b = e.name;
    if (!/\.resx$/i.test(b)) continue;
    const stem = b.slice(0, -5);
    if (stem.length <= name.length + 1 || stem.slice(0, name.length).toLowerCase() !== lower || stem[name.length] !== '.') continue;
    const c = stem.slice(name.length + 1);
    if (isCultureName(c)) cultures.push({ culture: c, path: join(dir, b) });
  }
  cultures.sort((a, b) => a.culture.localeCompare(b.culture));
  return { name, dir, neutral: join(dir, `${name}.resx`), cultures };
}

export async function createResxFile(path: string, text: string): Promise<void> {
  await platform().fs.writeBytes(path, encoder.encode(text), { atomic: true });
}

export async function readBytesText(path: string): Promise<string> {
  return decoder.decode(await platform().fs.readBytes(path));
}

/** All .resx files below `root` (bin/obj/node_modules/.git excluded). Bounded to `cap` files. */
export async function listResxFiles(root: string, signal: AbortSignal, cap = 2000): Promise<string[]> {
  const out: string[] = [];
  const it = platform().search.listFiles(root, { exclude: ['**/bin/**', '**/obj/**', '**/node_modules/**', '**/.git/**'], respectGitignore: true }, signal);
  for await (const batch of it) {
    for (const p of batch) if (/\.resx$/i.test(p)) out.push(p);
    if (out.length >= cap) break;
  }
  return out;
}

/** Neutral resx files only (culture files are reached through their group). */
export async function listGroups(root: string, signal: AbortSignal): Promise<GroupInfo[]> {
  const files = await listResxFiles(root, signal);
  const seen = new Set<string>();
  const groups: GroupInfo[] = [];
  for (const f of files) {
    const g = await discoverGroup(f);
    const k = g.neutral.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    if (await platform().fs.stat(g.neutral)) groups.push(g);
  }
  return groups;
}
