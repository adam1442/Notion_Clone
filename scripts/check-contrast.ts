/**
 * WCAG AA gate for the design tokens (npm run check:contrast, part of CI).
 * Parses src/styles/themes.css + accents.css, resolves var() chains for every
 * theme x accent combination and checks each text/background pair >= 4.5:1
 * (>= 3:1 for the non-text focus ring).
 */
import { readFileSync } from 'node:fs';
import { contrast } from './lib/color';

const read = (file: string): string =>
  readFileSync(new URL(`../src/styles/${file}`, import.meta.url), 'utf8');

type Vars = Map<string, string>;

function parseRules(css: string): Map<string, Vars> {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = new Map<string, Vars>();
  for (const match of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = (match[1] ?? '').trim().replace(/\s+/g, ' ');
    const vars: Vars = rules.get(selector) ?? new Map();
    for (const decl of (match[2] ?? '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      vars.set(decl[1] ?? '', (decl[2] ?? '').trim());
    }
    rules.set(selector, vars);
  }
  return rules;
}

const rules = new Map<string, Vars>();
for (const file of ['themes.css', 'accents.css']) {
  for (const [selector, vars] of parseRules(read(file))) {
    rules.set(selector, new Map([...(rules.get(selector) ?? []), ...vars]));
  }
}
const ACCENTS = ['indigo', 'blue', 'teal', 'green', 'rose', 'amber'];

function layer(selector: string): Vars {
  const vars = rules.get(selector);
  if (!vars) throw new Error(`Selector not found in token files: ${selector}`);
  return vars;
}

function resolve(name: string, vars: Vars, depth = 0): string {
  const value = vars.get(name);
  if (value === undefined) throw new Error(`Undefined token ${name}`);
  const ref = /^var\((--[\w-]+)\)$/.exec(value);
  if (ref && depth < 10) return resolve(ref[1] ?? '', vars, depth + 1);
  if (!value.startsWith('#')) throw new Error(`Token ${name} is not a hex colour: ${value}`);
  return value;
}

/** [foreground token, background token, minimum ratio] */
const PAIRS: Array<[string, string, number]> = [];
for (const fg of ['--text-primary', '--text-secondary', '--text-muted']) {
  for (const bg of [
    '--surface-app',
    '--surface-sidebar',
    '--surface-raised',
    '--surface-hover',
    '--surface-active',
  ]) {
    PAIRS.push([fg, bg, 4.5]);
  }
}
for (const bg of [
  '--surface-app',
  '--surface-sidebar',
  '--surface-raised',
  '--surface-hover',
  '--accent-surface',
  '--accent-surface-strong',
]) {
  PAIRS.push(['--accent-text', bg, 4.5]);
}
PAIRS.push(['--text-on-accent', '--accent', 4.5], ['--text-on-accent', '--accent-hover', 4.5]);
PAIRS.push(['--text-on-accent', '--danger-solid', 4.5]);
for (const tone of ['success', 'warn', 'danger', 'info']) {
  for (const bg of [`--${tone}-bg`, '--surface-app', '--surface-raised'])
    PAIRS.push([`--${tone}-fg`, bg, 4.5]);
}
PAIRS.push(
  ['--text-primary', '--accent-surface', 4.5],
  ['--text-primary', '--accent-surface-strong', 4.5],
);
PAIRS.push(['--focus-color', '--surface-app', 3], ['--focus-color', '--surface-sidebar', 3]);

let failures = 0;
let checked = 0;
for (const theme of ['light', 'dark'] as const) {
  const themeSelector = theme === 'light' ? ":root, [data-theme='light']" : "[data-theme='dark']";
  for (const accent of ACCENTS) {
    const accentSelector =
      theme === 'light'
        ? accent === 'indigo'
          ? ":root, [data-accent='indigo']"
          : `[data-accent='${accent}']`
        : `[data-theme='dark'][data-accent='${accent}']`;
    const vars: Vars = new Map([...layer(themeSelector), ...layer(accentSelector)]);
    for (const [fg, bg, min] of PAIRS) {
      const ratio = contrast(resolve(fg, vars), resolve(bg, vars));
      checked += 1;
      if (ratio < min) {
        failures += 1;
        console.error(
          `FAIL ${theme}/${accent}: ${fg} on ${bg} = ${ratio.toFixed(2)} (needs ${min})`,
        );
      }
    }
  }
}

if (failures > 0) {
  console.error(`\n${failures} of ${checked} contrast checks failed.`);
  process.exit(1);
}
console.log(`All ${checked} contrast checks passed (WCAG AA).`);
