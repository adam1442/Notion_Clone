// Screenshots of the harness into docs/profiler/screenshots. Needs Playwright outside the repo: PW=/path/to/node_modules/playwright
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PW ?? 'playwright');
const shots = [
  ['start-dark', 'screen=start&theme=dark', 1100, 620], ['start-light', 'screen=start&theme=light', 1100, 620], ['start-narrow-320', 'screen=start&theme=dark', 320, 620],
  ['insights-dark', 'screen=insights&theme=dark', 1100, 620], ['insights-light', 'screen=insights&theme=light', 1100, 620], ['healthy-light', 'screen=healthy&theme=light', 900, 460],
  ['learn-dark', 'screen=learn&theme=dark', 1100, 620], ['tour-light', 'screen=tour&theme=light', 900, 520], ['shortcuts-dark', 'screen=shortcuts&theme=dark', 900, 520], ['untrusted-dark', 'screen=untrusted&theme=dark', 900, 420], ['host-missing-light', 'screen=missing&theme=light', 900, 420], ['recording-dark', 'screen=recording&theme=dark', 900, 520],
  ['failed-light', 'screen=failed&theme=light', 900, 420], ['overview-partial-dark', 'screen=overview&theme=dark', 1100, 620],
  ['debug-narrow-light', 'screen=debug&theme=light', 480, 620],
];
const browser = await chromium.launch();
const errors = new Set();
for (const [name, query, width, height] of shots) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => errors.add(`${name}: ${e.message}`));
  await page.goto(`http://localhost:4599/?${query}`);
  await page.waitForSelector('.kp-root', { timeout: 30000 }).catch(() => console.log('NO ROOT', name, [...errors]));
  if (query.includes('screen=learn')) await page.waitForSelector('.kp-learn .md-img, .kp-learn h1', { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `docs/profiler/screenshots/${name}.png` });
  await page.close();
}
await browser.close();
console.log([...errors].slice(0, 5).join('\n') || 'no page errors');
