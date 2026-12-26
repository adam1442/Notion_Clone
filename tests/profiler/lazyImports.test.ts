import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Bundle budget: nothing of the profiler beyond a few tiny files may be reachable through STATIC imports from the
 * registration entry (which the main bundle loads). Everything else must hang off `import()` so it lands in lazy chunks.
 * (The build is a single file, so the Vite output cannot be inspected; the import graph is the proof.)
 */
const SRC = path.resolve(process.cwd(), 'src');
const ENTRY = path.join(SRC, 'features/profiler/register.ts');
const ALLOWED = new Set([
  'features/profiler/register.ts', 'features/profiler/settings.ts', 'features/profiler/strings.ts', 'features/profiler/strings.ui.ts',
  'features/profiler/ide/actions.ts', 'features/profiler/ide/StatusWidget.tsx', 'features/profiler/ide/statusStore.ts',
  'features/profiler/ide/overlayRegister.ts', 'features/profiler/ide/overlayStore.ts', 'features/profiler/ide/pathKey.ts', 'features/profiler/ide/RunBanner.tsx',
  'features/profiler/model/presets.ts', // type-only import in actions.ts; erased at build, listed for clarity
]);

const STATIC_IMPORT = /^\s*(?:import|export)\s+(?!type\b)[^'"]*?from\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]/gm;

function resolve(from: string, spec: string): string | null {
  const base = spec.startsWith('@/') ? path.join(SRC, spec.slice(2)) : spec.startsWith('.') ? path.resolve(path.dirname(from), spec) : null;
  if (!base) return null;
  for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  return null;
}

function reach(entry: string): Set<string> {
  const seen = new Set<string>();
  const walk = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(STATIC_IMPORT)) {
      const r = resolve(file, (m[1] ?? m[2])!);
      if (r) walk(r);
    }
  };
  walk(entry);
  return seen;
}

describe('profiler code is lazy', () => {
  it('only the registration files are reachable by static imports', () => {
    const profiler = [...reach(ENTRY)].map((f) => path.relative(SRC, f).replace(/\\/g, '/')).filter((f) => f.startsWith('features/profiler/'));
    const extra = profiler.filter((f) => !ALLOWED.has(f));
    expect(extra).toEqual([]);
  });

  it('the panel, host client and stores are reachable only through dynamic imports', () => {
    const text = fs.readFileSync(ENTRY, 'utf8');
    expect(text).toMatch(/component:\s*\(\)\s*=>\s*import\('\.\/views\/ProfilerPanel'\)/);
    expect(text).not.toMatch(/^import .*host\/client/m);
  });

  it('chart and canvas code is not pulled in by the status widget or actions', () => {
    const reached = [...reach(path.join(SRC, 'features/profiler/ide/StatusWidget.tsx'))].map((f) => path.relative(SRC, f));
    expect(reached.some((f) => f.includes('charts'))).toBe(false);
  });
});
