import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import type { VirtualFile } from '@/core/io/importer';

/** Test helper: reads a directory under /tests/fixtures as virtual files (paths relative to `dir`). */
const ROOT = path.resolve(__dirname, '../../tests/fixtures');

export function fixtureText(relative: string): string {
  return readFileSync(path.join(ROOT, relative), 'utf8');
}

export function loadFixtureDir(relative: string): VirtualFile[] {
  const base = path.join(ROOT, relative);
  const out: VirtualFile[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else out.push({ path: path.relative(base, full).split(path.sep).join('/'), data: new Uint8Array(readFileSync(full)) });
    }
  };
  walk(base);
  return out;
}
