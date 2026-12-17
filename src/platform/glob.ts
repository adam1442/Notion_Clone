/** Small glob / .gitignore engine shared by MemoryFs watchers and MemorySearch. Paths use `/`. */

function escapeRe(c: string): string {
  return /[.+^${}()|[\]\\]/.test(c) ? `\\${c}` : c;
}

function globBody(g: string): string {
  let out = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        if (g[i + 2] === '/') {
          out += '(?:.*/)?';
          i += 2;
        } else {
          out += '.*';
          i += 1;
        }
      } else out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else if (c === '{') {
      const end = g.indexOf('}', i);
      if (end > i) {
        out += `(?:${g.slice(i + 1, end).split(',').map(globBody).join('|')})`;
        i = end;
      } else out += '\\{';
    } else out += escapeRe(c);
  }
  return out;
}

export function globToRegExp(glob: string): RegExp {
  return new RegExp(`^${globBody(glob)}$`);
}

/** Matches when the glob matches the whole relative path, or (for slash-less globs) any path segment. */
export function matchesGlob(relPath: string, glob: string): boolean {
  if (!glob.includes('/')) {
    const re = globToRegExp(glob);
    return relPath.split('/').some((s) => re.test(s));
  }
  return globToRegExp(glob.replace(/^\//, '')).test(relPath);
}

export function matchesAny(relPath: string, globs: readonly string[] | undefined): boolean {
  return !!globs && globs.some((g) => matchesGlob(relPath, g));
}

interface IgnoreRule { negate: boolean; dirOnly: boolean; exact: RegExp; child: RegExp }

/** Compiles gitignore-style lines into a predicate over root-relative paths. */
export function compileIgnore(lines: readonly string[]): (relPath: string, isDir: boolean) => boolean {
  const rules: IgnoreRule[] = [];
  for (const raw of lines) {
    let line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const negate = line.startsWith('!');
    if (negate) line = line.slice(1);
    const dirOnly = line.endsWith('/');
    if (dirOnly) line = line.slice(0, -1);
    const anchored = line.includes('/');
    line = line.replace(/^\//, '');
    const body = globBody(line);
    const head = anchored ? '^' : '(?:^|.*/)';
    rules.push({ negate, dirOnly, exact: new RegExp(`${head}${body}$`), child: new RegExp(`${head}${body}/.+$`) });
  }
  return (relPath, isDir) => {
    let ignored = false;
    for (const r of rules) {
      const hit = r.child.test(relPath) || (r.exact.test(relPath) && (!r.dirOnly || isDir));
      if (hit) ignored = !r.negate;
    }
    return ignored;
  };
}
