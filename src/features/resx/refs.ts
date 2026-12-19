import { platform } from '@/app/services';
import { readFileText, writeFileText } from '@/features/project/msbuildxml/io';
import { sanitizeResourceKey } from './keys';
import type { RefHit } from './resxDialogs';

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const INCLUDE = ['**/*.cs', '**/*.xaml', '**/*.cshtml', '**/*.razor', '**/*.vb'];
const EXCLUDE = ['**/bin/**', '**/obj/**', '**/node_modules/**', '**/.git/**', '**/*.Designer.cs', '**/*.g.cs', '**/*.g.i.cs'];

/** Precise matcher (lookarounds are fine in JS; the search backend only gets the plain literal). */
export function usageRegex(className: string, key: string): RegExp {
  const k = esc(sanitizeResourceKey(key));
  return new RegExp(`(?<![\\p{L}\\p{Nd}_.])${esc(className)}\\.${k}(?![\\p{L}\\p{Nd}_])|(?<=GetString\\(\\s*")${esc(key)}(?=")`, 'gu');
}

const replacement = (className: string, oldKey: string, newKey: string) => (m: string): string => (m.startsWith(`${className}.`) ? `${className}.${sanitizeResourceKey(newKey)}` : newKey) + (oldKey ? '' : '');

/** Best-effort text search for `Class.Key` and `GetString("Key")` in code and XAML. */
export async function findKeyRefs(root: string, className: string, oldKey: string, newKey: string, signal: AbortSignal): Promise<RefHit[]> {
  const q = { root, pattern: `${esc(className)}\\.${esc(sanitizeResourceKey(oldKey))}|GetString\\(\\s*"${esc(oldKey)}"`, isRegex: true, caseSensitive: true, wholeWord: false, include: INCLUDE, exclude: EXCLUDE, respectGitignore: true, maxResults: 2000 };
  const re = usageRegex(className, oldKey);
  const rep = replacement(className, oldKey, newKey);
  const hits: RefHit[] = [];
  const seen = new Set<string>();
  for await (const batch of platform().search.findInFiles(q, signal)) {
    for (const m of batch) {
      const id = `${m.path}:${m.line}`;
      re.lastIndex = 0;
      if (seen.has(id) || !re.test(m.preview)) continue;
      seen.add(id);
      re.lastIndex = 0;
      hits.push({ file: m.path, line: m.line, before: m.preview.trim(), after: m.preview.replace(re, rep).trim() });
    }
  }
  return hits;
}

/** Applies the rename to every file in `hits` (Local History snapshot per file via the shared writer). Returns the number of files changed. */
export async function applyKeyRename(hits: readonly RefHit[], className: string, oldKey: string, newKey: string): Promise<number> {
  const files = [...new Set(hits.map((h) => h.file))];
  const rep = replacement(className, oldKey, newKey);
  let changed = 0;
  for (const f of files) {
    try {
      const cur = await readFileText(f);
      const next = cur.text.replace(usageRegex(className, oldKey), rep);
      if (next !== cur.text && !(await writeFileText(f, next, 'Rename resource key'))) changed++;
    } catch { /* unreadable file: skipped, the preview already told the user it is best-effort */ }
  }
  return changed;
}
