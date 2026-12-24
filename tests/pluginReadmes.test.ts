import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Built-in plugin READMEs are shown in the plugin manager, so a removed command must not stay advertised there.
const root = resolve(__dirname, '..');
const builtinRoot = join(root, 'src/plugins/builtin');
const snapshot = readFileSync(join(root, 'tests/golden/registries.main.json'), 'utf8');
const readmes = readdirSync(builtinRoot)
  .map((name) => ({ name, path: join(builtinRoot, name, 'README.md') }))
  .filter(({ path }) => existsSync(path));

/** Second column of a "| Command | Action id | Shortcut |" row. */
const ACTION_ROW = /^\|[^|]+\| *`([\w-]+(?:\.[\w-]+)+)` *\|[^|]*\|\s*$/gm;

describe('built-in plugin READMEs', () => {
  it.each(readmes)('$name lists only registered actions', ({ name, path }) => {
    const listed = [...readFileSync(path, 'utf8').matchAll(ACTION_ROW)].map((match) => match[1]);
    // The GLSL plugin registers its actions on activation, so they are not part of the startup snapshot.
    const missing = name === 'glsl' ? [] : listed.filter((id) => !snapshot.includes(`"${id}"`));
    expect(missing).toEqual([]);
  });
});
