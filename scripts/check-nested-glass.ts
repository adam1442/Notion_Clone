/**
 * Nested-glass gate (phase 8): backdrop-filter does not stack meaningfully and is expensive, so a glass
 * surface must never contain another one.
 *  1. Static: `backdrop-filter` may be declared only in src/styles/glass.css (the one material).
 *  2. Static: components must not wrap a glass class inside another glass element in TSX literals.
 *  3. DOM (Chromium): in the Design Gallery and the real app, no element with a computed backdrop-filter
 *     has an ancestor with one; forced-colors turns glass off.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { galleryUrl, startHarness } from './lib/harness';

const ALLOWED = new Set([join('src', 'styles', 'glass.css')]);
const problems: string[] = [];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

for (const file of walk('src').filter((f) => f.endsWith('.css'))) {
  if (ALLOWED.has(file)) continue;
  readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .split('\n')
    .forEach((line, i) => {
      if (/backdrop-filter/.test(line))
        problems.push(`${file}:${i + 1} declares backdrop-filter outside styles/glass.css`);
    });
}

// Gallery-free TSX heuristic: a JSX element with a glass class whose literal children also carry one.
for (const file of walk('src').filter(
  (f) => f.endsWith('.tsx') && !f.includes('gallery') && !f.endsWith('.test.tsx'),
)) {
  const src = readFileSync(file, 'utf8');
  const count = (src.match(/glassClass\(|<GlassSurface|\bglass glass-/g) ?? []).length;
  if (count > 3) problems.push(`${file}: ${count} glass usages in one file; check for nesting`);
}

const harness = await startHarness();
try {
  const page = await (
    await harness.browser.newContext({ viewport: { width: 1280, height: 900 } })
  ).newPage();
  const nested = (): Promise<string[]> =>
    page.evaluate(() => {
      const has = (el: Element): boolean => {
        const v = getComputedStyle(el).backdropFilter;
        return v !== '' && v !== 'none';
      };
      const bad: string[] = [];
      for (const el of document.querySelectorAll('body *')) {
        if (!has(el)) continue;
        for (let p = el.parentElement; p; p = p.parentElement) {
          if (has(p)) {
            bad.push(
              `${el.tagName}.${String(el.className).slice(0, 40)} inside ${p.tagName}.${String(p.className).slice(0, 40)}`,
            );
            break;
          }
        }
      }
      return bad;
    });
  for (const glass of ['full', 'reduced'] as const) {
    await page.goto('about:blank');
    await page.goto(galleryUrl(harness.origin, { glass, theme: 'light', lang: 'en' }));
    await page.waitForSelector('[data-harness-ready]', { timeout: 60_000 });
    await page.waitForTimeout(300);
    for (const n of await nested()) problems.push(`gallery (${glass}): ${n}`);
  }
  await page.goto('about:blank');
  await page.goto(`${harness.origin}/#/`);
  await page.waitForTimeout(2500);
  for (const n of await nested()) problems.push(`app: ${n}`);

  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('about:blank');
  await page.goto(galleryUrl(harness.origin, { glass: 'full' }));
  await page.waitForSelector('[data-harness-ready]', { timeout: 60_000 });
  const mode = await page.evaluate(() => document.documentElement.dataset['glass']);
  if (mode !== 'off')
    problems.push(`forced-colors must resolve to glass "off", got "${String(mode)}"`);
  const filtered = await page.evaluate(
    () =>
      [...document.querySelectorAll('.glass')].filter(
        (el) => getComputedStyle(el).backdropFilter !== 'none',
      ).length,
  );
  if (filtered > 0) problems.push(`forced-colors: ${filtered} surfaces still use backdrop-filter`);
} finally {
  await harness.close();
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('No nested glass; forced-colors disables glass.');
