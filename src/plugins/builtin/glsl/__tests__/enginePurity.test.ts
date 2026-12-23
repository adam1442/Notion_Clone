import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const engineDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../engine');
const files = fs.readdirSync(engineDir).filter((name) => name.endsWith('.ts'));

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}

/** Removes string and template literal contents so words inside them (`'require'`, `'Buffer'`) are not mistaken for globals. */
function stripStrings(source: string): string {
  return source.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, "''");
}

function importSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  const pattern = /(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const match of source.matchAll(pattern)) {
    specifiers.push(match[1] ?? match[2] ?? match[3]);
  }
  return specifiers;
}

describe('engine purity (runs identically in node, a Worker and the UI thread)', () => {
  it('contains the expected modules', () => {
    for (const name of ['source', 'lexer', 'tokens', 'keywords', 'preprocessor', 'macros', 'condExpr', 'parser', 'ast', 'astPrinter', 'binder', 'symbols', 'diagnostics', 'targets']) {
      expect(files, `${name}.ts`).toContain(`${name}.ts`);
    }
  });

  it.each(files)('%s imports only sibling modules', (file) => {
    const source = stripComments(fs.readFileSync(path.join(engineDir, file), 'utf8'));
    for (const specifier of importSpecifiers(source)) {
      expect(specifier.startsWith('./'), `${file} imports '${specifier}'`).toBe(true);
      expect(specifier.includes('..'), `${file} imports '${specifier}'`).toBe(false);
      expect(fs.existsSync(path.join(engineDir, `${specifier.slice(2)}.ts`)), `${file} → ${specifier}`).toBe(true);
    }
  });

  it.each(files)('%s uses no DOM, Node or Monaco globals', (file) => {
    const source = stripStrings(stripComments(fs.readFileSync(path.join(engineDir, file), 'utf8')));
    const banned = /\b(window|document|navigator|localStorage|sessionStorage|process|Buffer|monaco|React|postMessage|importScripts|fetch|XMLHttpRequest)\b|\brequire\s*\(|\beval\s*\(|new Function/;
    const match = banned.exec(source);
    expect(match?.[0] ?? null, `${file}`).toBeNull();
  });

  it.each(files)('%s stays reasonably small', (file) => {
    const lines = fs.readFileSync(path.join(engineDir, file), 'utf8').split('\n').length;
    expect(lines, `${file} has ${lines} lines`).toBeLessThanOrEqual(800);
  });

  it('has no module whose name differs only by case', () => {
    const lower = new Set(files.map((file) => file.toLowerCase()));
    expect(lower.size).toBe(files.length);
  });

  it('has no import cycle', () => {
    const graph = new Map<string, string[]>();
    for (const file of files) {
      const source = stripComments(fs.readFileSync(path.join(engineDir, file), 'utf8'));
      graph.set(file.replace('.ts', ''), importSpecifiers(source).map((specifier) => specifier.slice(2)));
    }
    const state = new Map<string, number>();
    const visit = (node: string, trail: string[]): void => {
      if (state.get(node) === 2) {
        return;
      }
      expect(state.get(node), `cycle: ${[...trail, node].join(' → ')}`).not.toBe(1);
      state.set(node, 1);
      for (const next of graph.get(node) ?? []) {
        visit(next, [...trail, node]);
      }
      state.set(node, 2);
    };
    for (const node of graph.keys()) {
      visit(node, []);
    }
  });
});
