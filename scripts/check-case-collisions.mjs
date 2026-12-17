// Fails when two source files differ only by letter case in their module name (e.g. ui/ContextMenu.tsx and
// ui/contextMenu.ts). Linux resolves `@/ui/ContextMenu` to the .tsx file, but on Windows / macOS (case-insensitive
// file systems) Vite resolves it to contextMenu.ts and the build breaks. Run by CI before the build.
import { readdirSync } from 'node:fs';
import { join, extname, basename } from 'node:path';

const roots = ['src'];
const seen = new Map();
const bad = [];

function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      walk(p);
      continue;
    }
    const stem = basename(e.name, extname(e.name));
    const key = join(dir, stem).toLowerCase();
    const prev = seen.get(key);
    if (prev && prev.stem !== stem) bad.push([prev.path, p]);
    else if (!prev) seen.set(key, { stem, path: p });
  }
}

roots.forEach(walk);
if (bad.length > 0) {
  console.error('Case-only module name collisions (rename one of each pair):');
  for (const [a, b] of bad) console.error(`  ${a}  <->  ${b}`);
  process.exit(1);
}
console.log('No case-only module name collisions.');
