/**
 * Glass contrast gate (phase 8, the main quality gate). Renders every glass component of the Design
 * Gallery over WORST-CASE backdrops (pure white, pure black, 1px checkerboard, saturated R/G/B, a noisy
 * photo-like gradient) in every theme x glass mode x direction, screenshots the page with all text hidden,
 * and samples the REAL rendered pixels behind every text run / icon / placeholder. The reported ratio is
 * the worst pixel. Fails if text < 4.5:1 (large text 3:1) or an icon/UI glyph < 3:1.
 *
 *   npm run check:glass-contrast            full matrix
 *   npm run check:glass-contrast -- --quick light+dark, fa only, 3 backdrops
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { galleryUrl, startHarness } from './lib/harness';

const THEMES = ['light', 'dark'] as const;
const MODES = ['full', 'reduced', 'off'] as const;
const LANGS = ['fa', 'en'] as const;
const quick = process.argv.includes('--quick');
const BACKDROPS = quick
  ? (['white', 'black', 'checker'] as const)
  : (['white', 'black', 'checker', 'red', 'green', 'blue', 'noise'] as const);

interface Item {
  sample: string;
  kind: 'text' | 'icon';
  label: string;
  rect: [number, number, number, number];
  color: string;
  large: boolean;
}
interface Result extends Item {
  ratio: number;
  min: number;
}

const HIDE_TEXT = `
  *, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }
  [data-glass-sample], [data-glass-sample] * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; }
  [data-glass-sample] svg, [data-glass-sample] svg * { stroke: transparent !important; fill: transparent !important; }
  [data-glass-sample] input::placeholder { color: transparent !important; }
`;

const harness = await startHarness();
const results: Array<Result & { theme: string; mode: string; lang: string; bg: string }> = [];
try {
  const context = await harness.browser.newContext({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
  });
  // tsx/esbuild wraps named functions with __name(); page.evaluate serialises them without it.
  await context.addInitScript('globalThis.__name = (fn) => fn;');
  const page = await context.newPage();
  for (const theme of THEMES)
    for (const mode of MODES)
      for (const lang of quick ? (['fa'] as const) : LANGS)
        for (const bg of BACKDROPS) {
          // Hash-only navigation would keep the previous run's injected styles: always start clean.
          await page.goto('about:blank');
          await page.goto(galleryUrl(harness.origin, { theme, glass: mode, lang, bg }));
          await page.waitForSelector('[data-harness-ready]', { timeout: 60_000 });
          await page.waitForFunction(
            ([t, l, m]) =>
              document.documentElement.dataset['theme'] === t &&
              document.documentElement.lang === l &&
              document.documentElement.dataset['glass'] === m,
            [theme, lang, mode] as const,
          );
          await page.waitForTimeout(350);
          const items = await page.evaluate((): Item[] => {
            const out: Item[] = [];
            const ctx = document
              .createElement('canvas')
              .getContext('2d', { willReadFrequently: true });
            const rgba = (css: string): string => {
              if (!ctx) return css;
              ctx.clearRect(0, 0, 1, 1);
              ctx.fillStyle = '#000';
              ctx.fillStyle = css;
              ctx.fillRect(0, 0, 1, 1);
              const d = ctx.getImageData(0, 0, 1, 1).data;
              return `${d[0]},${d[1]},${d[2]},${(d[3] ?? 255) / 255}`;
            };
            const skip = (el: Element): boolean =>
              Boolean(el.closest('[disabled],[data-disabled],[aria-disabled="true"]'));
            for (const sample of document.querySelectorAll<HTMLElement>('[data-glass-sample]')) {
              const name = sample.dataset['glassSample'] ?? '?';
              const walker = document.createTreeWalker(sample, NodeFilter.SHOW_TEXT);
              for (let n = walker.nextNode(); n; n = walker.nextNode()) {
                const text = (n.textContent ?? '').trim();
                const el = n.parentElement;
                if (!text || !el || skip(el)) continue;
                const cs = getComputedStyle(el);
                const size = Number.parseFloat(cs.fontSize);
                const weight = Number.parseInt(cs.fontWeight, 10);
                const range = document.createRange();
                range.selectNodeContents(n);
                for (const r of range.getClientRects()) {
                  if (r.width < 3 || r.height < 3) continue;
                  out.push({
                    sample: name,
                    kind: 'text',
                    label: text.slice(0, 28),
                    rect: [r.x + scrollX, r.y + scrollY, r.width, r.height],
                    color: rgba(cs.color),
                    large: size >= 24 || (size >= 18.66 && weight >= 700),
                  });
                }
              }
              for (const svg of sample.querySelectorAll('svg')) {
                if (skip(svg)) continue;
                const r = svg.getBoundingClientRect();
                out.push({
                  sample: name,
                  kind: 'icon',
                  label: 'icon',
                  rect: [r.x + scrollX, r.y + scrollY, r.width, r.height],
                  color: rgba(getComputedStyle(svg).color),
                  large: false,
                });
              }
              for (const input of sample.querySelectorAll('input')) {
                const r = input.getBoundingClientRect();
                const empty = input.value === '';
                const cs = empty
                  ? getComputedStyle(input, '::placeholder')
                  : getComputedStyle(input);
                out.push({
                  sample: name,
                  kind: 'text',
                  label: empty ? 'placeholder' : 'input value',
                  rect: [
                    r.x + scrollX + 12,
                    r.y + scrollY + 6,
                    Math.max(10, r.width - 24),
                    Math.max(4, r.height - 12),
                  ],
                  color: rgba(cs.color),
                  large: false,
                });
              }
            }
            return out;
          });

          await page.addStyleTag({ content: HIDE_TEXT });
          const shot = (await page.screenshot({ fullPage: true })).toString('base64');
          const measured = await page.evaluate(
            async ([b64, list]: [string, Item[]]): Promise<number[]> => {
              const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
              const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
              const canvas = document.createElement('canvas');
              canvas.width = bmp.width;
              canvas.height = bmp.height;
              const g = canvas.getContext('2d', { willReadFrequently: true });
              if (!g) return list.map(() => 0);
              g.drawImage(bmp, 0, 0);
              const lin = (v: number): number => {
                const c = v / 255;
                return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
              };
              const lum = (r: number, gg: number, b: number): number =>
                0.2126 * lin(r) + 0.7152 * lin(gg) + 0.0722 * lin(b);
              return list.map((item) => {
                const [x, y, w, h] = item.rect;
                const x0 = Math.max(0, Math.floor(x) + 1);
                const y0 = Math.max(0, Math.floor(y) + 1);
                const ww = Math.max(1, Math.min(bmp.width - x0, Math.floor(w) - 2));
                const hh = Math.max(1, Math.min(bmp.height - y0, Math.floor(h) - 2));
                const data = g.getImageData(x0, y0, ww, hh).data;
                const [fr = 0, fg = 0, fb = 0, fa = 1] = item.color.split(',').map(Number);
                let worst = 21;
                for (let i = 0; i < data.length; i += 4) {
                  const br = data[i] ?? 0,
                    bg = data[i + 1] ?? 0,
                    bb = data[i + 2] ?? 0;
                  const lf = lum(
                    fr * fa + br * (1 - fa),
                    fg * fa + bg * (1 - fa),
                    fb * fa + bb * (1 - fa),
                  );
                  const lb = lum(br, bg, bb);
                  const ratio = (Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05);
                  if (ratio < worst) worst = ratio;
                }
                return worst;
              });
            },
            [shot, items] as [string, Item[]],
          );
          items.forEach((item, i) => {
            const ratio = measured[i] ?? 0;
            const min = item.kind === 'icon' || item.large ? 3 : 4.5;
            results.push({ ...item, ratio, min, theme, mode, lang, bg });
          });
          process.stdout.write('.');
        }
} finally {
  await harness.close();
}

const failures = results.filter((r) => r.ratio < r.min);
const summary = new Map<string, { text: number; icon: number }>();
for (const r of results) {
  const key = `${r.theme}/${r.mode}`;
  const row = summary.get(key) ?? { text: 99, icon: 99 };
  if (r.kind === 'text') row.text = Math.min(row.text, r.ratio);
  else row.icon = Math.min(row.icon, r.ratio);
  summary.set(key, row);
}
console.log('\n\nWorst-case contrast (min over all samples, backdrops, languages):');
console.log('theme/mode        text    icon');
for (const [key, v] of summary)
  console.log(
    `${key.padEnd(16)} ${v.text.toFixed(2).padStart(6)} ${v.icon.toFixed(2).padStart(6)}`,
  );
mkdirSync('docs', { recursive: true });
writeFileSync(
  'docs/glass-contrast-report.json',
  JSON.stringify(
    {
      generated: new Date().toISOString(),
      quick,
      checked: results.length,
      summary: Object.fromEntries(summary),
      failures: failures.slice(0, 200),
    },
    null,
    1,
  ),
);
if (failures.length > 0) {
  const worst = new Map<
    string,
    Result & { theme: string; mode: string; lang: string; bg: string }
  >();
  for (const f of failures) {
    const k = `${f.sample}|${f.theme}|${f.mode}`;
    const prev = worst.get(k);
    if (!prev || f.ratio < prev.ratio) worst.set(k, f);
  }
  console.error(
    `\n${failures.length} of ${results.length} measurements below threshold. Worst per sample/theme/mode:`,
  );
  for (const f of worst.values())
    console.error(
      `  ${f.sample.padEnd(8)} ${f.theme}/${f.mode} ${f.lang} bg=${f.bg} ${f.kind} "${f.label}" ${f.ratio.toFixed(2)} < ${f.min}`,
    );
  process.exit(1);
}
console.log(`\nAll ${results.length} measurements pass (text >= 4.5:1, large text/icons >= 3:1).`);
