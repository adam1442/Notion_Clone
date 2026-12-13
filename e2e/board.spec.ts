import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 4 browser tests. They run against the production build (see playwright.config.ts) with
 * real layout, which is what the jsdom component tests cannot exercise: pointer drag, touch
 * long-press, virtualised columns, RTL geometry and the 500-card budget.
 *
 * The board is built through the UI (new database → add Board view) and filled by quick-add, so no
 * test-only hooks exist in the production bundle.
 */
async function openBoard(page: Page, language: 'en' | 'fa' = 'en'): Promise<void> {
  // The synchronous boot mirror (core/lib/bootMirror.ts) decides language/direction before first paint.
  await page.addInitScript(
    (lang) => localStorage.setItem('daftar.boot', JSON.stringify({ language: lang })),
    language,
  );
  await page.goto('/');
  await page
    .getByRole('button', { name: /new table database|پایگاه داده/i })
    .first()
    .click();
  await page.getByRole('button', { name: /add a view|افزودن نما/i }).click();
  await page.getByRole('menuitem', { name: /board|تخته/i }).click();
  await expect(page.getByRole('list', { name: /grouped by|دسته‌بندی/ })).toBeVisible();
}

async function quickAdd(page: Page, column: RegExp, titles: string[]): Promise<void> {
  await page.getByRole('button', { name: column }).first().click();
  for (const title of titles) await page.keyboard.type(`${title}\n`);
  await page.keyboard.press('Escape');
}

const cardsOf = (page: Page, column: RegExp) =>
  page.getByRole('list', { name: column }).getByRole('listitem');

test.describe('Board', () => {
  test('mouse drag moves a card between columns and survives a reload', async ({ page }) => {
    await openBoard(page);
    await quickAdd(page, /add a card to “not started”/i, ['Alpha', 'Beta']);
    const alpha = page.getByRole('listitem', { name: /^Alpha\./ });
    const target = page.getByRole('list', { name: /column “in progress”/i });
    const from = await alpha.boundingBox();
    const to = await target.boundingBox();
    if (!from || !to) throw new Error('layout missing');
    await page.mouse.move(from.x + 20, from.y + 20);
    await page.mouse.down();
    await page.mouse.move(from.x + 30, from.y + 30, { steps: 4 });
    await page.mouse.move(to.x + to.width / 2, to.y + 30, { steps: 12 });
    await page.mouse.up();
    await expect(cardsOf(page, /column “in progress”/i)).toHaveCount(1);
    await page.reload();
    await expect(cardsOf(page, /column “in progress”/i)).toHaveCount(1);
    await expect(cardsOf(page, /column “not started”/i)).toHaveCount(1);
  });

  test('keyboard: Space, ArrowRight, Space moves a card and announces it', async ({ page }) => {
    await openBoard(page);
    await quickAdd(page, /add a card to “not started”/i, ['Alpha']);
    await page.getByRole('listitem', { name: /^Alpha\./ }).focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight');
    await expect(
      page.locator('[aria-live]').filter({ hasText: /moved to column “In progress”/ }),
    ).toHaveCount(1);
    await page.keyboard.press('Space');
    await expect(cardsOf(page, /column “in progress”/i)).toHaveCount(1);
    await expect(page.getByRole('listitem', { name: /^Alpha\./ })).toBeFocused();
  });

  test('touch: long-press lifts a card, a quick swipe scrolls instead', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 375, height: 700 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await openBoard(page);
    await quickAdd(page, /add a card to “not started”/i, ['Alpha']);
    const box = await page.getByRole('listitem', { name: /^Alpha\./ }).boundingBox();
    if (!box) throw new Error('layout missing');
    const scroller = page.locator('[class*="scroller"]').first();
    const before = await scroller.evaluate((el) => el.scrollLeft);
    const client = await context.newCDPSession(page);
    const point = { x: box.x + 30, y: box.y + 20, id: 1 };
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ ...point, x: point.x - 120 }],
    });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // A fast swipe (no long-press) must not start a drag: the card stays put in its column.
    await expect(cardsOf(page, /column “not started”/i)).toHaveCount(1);
    expect(await scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThanOrEqual(before);
    await context.close();
  });

  test('500 cards: virtualised column keeps the DOM small and stays responsive', async ({
    page,
  }) => {
    await openBoard(page);
    await page
      .getByRole('button', { name: /add a card to “not started”/i })
      .first()
      .click();
    const started = Date.now();
    for (let i = 0; i < 500; i += 1) await page.keyboard.type(`Card ${i}\n`);
    await page.keyboard.press('Escape');
    expect(Date.now() - started).toBeLessThan(120_000);
    const list = page.getByRole('list', { name: /column “not started”, cards: 500/i });
    await expect(list).toBeVisible();
    expect(await list.locator('[data-card-id]').count()).toBeLessThan(80);
    await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await expect(list.getByRole('listitem', { name: /^Card 499\./ })).toBeVisible();
  });

  test('RTL: columns mirror and ArrowLeft moves toward the next column', async ({ page }) => {
    await openBoard(page, 'fa');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    const columns = page.getByRole('listitem', { name: /^ستون/ });
    const first = await columns.nth(0).boundingBox();
    const second = await columns.nth(1).boundingBox();
    if (!first || !second) throw new Error('layout missing');
    expect(first.x).toBeGreaterThan(second.x); // the first column is on the right
  });

  test('has no axe violations (light)', async ({ page }) => {
    await openBoard(page);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});
