// The analysis engine must reach the application only through the worker: walk the value imports from the plugin
// entry point and check that no engine module beyond the two tiny helpers is on the main thread.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const plugin = path.resolve(process.cwd(), 'src/plugins/builtin/glsl');

function reachable(entry: string): Set<string> {
  const seen = new Set<string>();
  const visit = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    const code = fs.readFileSync(file, 'utf8');
    for (const match of code.matchAll(/^(?:import|export)(?!\s+type\b)[^'";]*?['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]/gm)) {
      const base = path.resolve(path.dirname(file), match[1] ?? match[2]);
      const target = ['', '.ts', '.tsx', '/index.ts'].map((s) => base + s).find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
      if (target && /\.tsx?$/.test(target)) visit(target);
    }
  };
  visit(entry);
  return seen;
}

describe('main-thread footprint', () => {
  it('keeps the engine inside the worker', () => {
    const files = [...reachable(path.join(plugin, 'index.ts'))].map((f) => path.relative(plugin, f).replace(/\\/g, '/'));
    expect(files).toContain('editor/providers.ts');
    expect(files).not.toContain('editor/server.ts');
    expect(files.filter((f) => f.startsWith('engine/')).sort()).toEqual(['engine/stage.ts', 'engine/targets.ts']);
  });
});
