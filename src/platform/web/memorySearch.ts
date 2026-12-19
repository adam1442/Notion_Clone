import { compileIgnore, matchesAny } from '../glob';
import { readText } from '../fsUtils';
import { isUnder, normalize, relative } from '../path';
import type { SearchMatch, SearchQuery, SearchService } from '../types';
import { findMultiline } from '../multiline';
import type { MemoryFs } from './memoryFs';

const ALWAYS_SKIP = ['.git', 'bin', 'obj', 'node_modules'];

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Search over MemoryFs. Matching is done per line; results are streamed in batches. */
export class MemorySearch implements SearchService {
  constructor(private readonly fs: MemoryFs) {}

  private async visibleFiles(root: string, exclude: string[] | undefined, respectGitignore: boolean): Promise<string[]> {
    const r = normalize(root);
    let ignore: (rel: string, isDir: boolean) => boolean = () => false;
    if (respectGitignore) {
      try {
        ignore = compileIgnore((await readText(this.fs, `${r}/.gitignore`)).split(/\r?\n/));
      } catch {
        /* no .gitignore */
      }
    }
    return this.fs
      .listAllFiles(r)
      .filter((p) => isUnder(r, p))
      .filter((p) => {
        const rel = relative(r, p);
        if (respectGitignore && (matchesAny(rel, ALWAYS_SKIP) || ignore(rel, false))) return false;
        return !matchesAny(rel, exclude);
      })
      .sort();
  }

  async *listFiles(root: string, opts: { exclude?: string[]; respectGitignore: boolean }, signal: AbortSignal): AsyncIterable<string[]> {
    const files = await this.visibleFiles(root, opts.exclude, opts.respectGitignore);
    for (let i = 0; i < files.length; i += 200) {
      if (signal.aborted) return;
      yield files.slice(i, i + 200);
    }
  }

  async *findInFiles(q: SearchQuery, signal: AbortSignal): AsyncIterable<SearchMatch[]> {
    if (!q.pattern) return;
    const multi = q.multiline === true;
    const pat = multi ? (q.isRegex ? q.pattern.replace(/\\r\\n/g, '\\n') : q.pattern.replace(/\r\n?/g, '\n')) : q.pattern;
    const src = q.isRegex ? pat : escapeRe(pat);
    const re = new RegExp(q.wholeWord ? `(?<![\\p{L}\\p{N}_])(?:${src})(?![\\p{L}\\p{N}_])` : src, `${q.caseSensitive ? 'gu' : 'giu'}${multi ? 'm' : ''}`);
    const maxBytes = q.maxFileSize ?? 2 * 1024 * 1024;
    const root = normalize(q.root);
    let total = 0;
    for (const path of await this.visibleFiles(root, q.exclude, q.respectGitignore)) {
      if (signal.aborted || total >= q.maxResults) return;
      const rel = relative(root, path);
      if (q.include && q.include.length > 0 && !matchesAny(rel, q.include)) continue;
      const st = await this.fs.stat(path);
      if (st && st.size > maxBytes) continue; // binary / huge files are skipped
      const text = await readText(this.fs, path);
      if (text.includes('\u0000')) continue;
      if (multi) {
        const hits = findMultiline(text, re, q.maxResults - total).map((h): SearchMatch => ({ path, ...h }));
        if (hits.length > 0) {
          total += hits.length;
          yield hits;
        }
        continue;
      }
      const lines = text.split(/\r?\n/);
      const batch: SearchMatch[] = [];
      for (let i = 0; i < lines.length && total + batch.length < q.maxResults; i++) {
        re.lastIndex = 0;
        for (let m = re.exec(lines[i]); m; m = re.exec(lines[i])) {
          if (m[0].length === 0) {
            re.lastIndex++;
            continue;
          }
          batch.push({ path, line: i + 1, column: m.index + 1, length: m[0].length, preview: lines[i].length > 2000 ? lines[i].slice(0, 2000) : lines[i] });
        }
      }
      if (batch.length > 0) {
        total += batch.length;
        yield batch;
      }
    }
  }
}
