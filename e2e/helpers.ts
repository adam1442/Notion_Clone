import type { Locator, Page } from '@playwright/test';

/** Start every test in English/light unless a test overrides it, without clobbering later changes. */
export async function boot(page: Page, prefs: Record<string, string> = {}): Promise<void> {
  await page.addInitScript((initial) => {
    // The welcome tour is covered by its own spec; every other flow starts without it.
    localStorage.setItem('daftar.tour', 'done');
    if (!localStorage.getItem('daftar.boot')) {
      localStorage.setItem(
        'daftar.boot',
        JSON.stringify({
          language: 'en',
          theme: 'light',
          digits: 'latin',
          calendar: 'gregorian',
          ...initial,
        }),
      );
    }
  }, prefs);
  await page.goto('/');
  await page.getByRole('tree').waitFor();
}

export const item = (page: Page, name: string | RegExp): Locator =>
  page.getByRole('treeitem', { name, exact: typeof name === 'string' });

/** The visible row of a tree item (the draggable/droppable element). */
export const row = (page: Page, name: string): Locator =>
  item(page, name).locator(':scope > div').first();

export async function createRootPage(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'New page' }).click();
  const input = page.getByRole('textbox', { name: 'Page title' });
  await input.waitFor();
  await input.fill(title);
  await item(page, title).waitFor();
}

export async function addChild(page: Page, parent: string, title: string): Promise<void> {
  await row(page, parent).hover();
  await item(page, parent).getByRole('button', { name: 'Add a sub-page' }).first().click();
  const input = page.getByRole('textbox', { name: 'Page title' });
  await input.waitFor();
  await input.fill(title);
  await item(page, title).waitFor();
}

export async function treeNames(page: Page): Promise<string[]> {
  return page.getByRole('treeitem').evaluateAll((els) =>
    els.map((el) => {
      const labelId = el.getAttribute('aria-labelledby');
      return (labelId && document.getElementById(labelId)?.textContent) || '';
    }),
  );
}

/** Real pointer drag (dnd-kit PointerSensor needs intermediate moves to activate). */
export async function dragRow(
  page: Page,
  source: Locator,
  target: Locator,
  where: 'inside' | 'before' | 'after',
): Promise<void> {
  await page.waitForTimeout(350); // let expand/collapse animations finish before measuring
  const s = await source.boundingBox();
  const t = await target.boundingBox();
  if (!s || !t) throw new Error('Drag endpoints are not visible');
  const y =
    where === 'inside' ? t.y + t.height / 2 : where === 'before' ? t.y + 2 : t.y + t.height - 2;
  await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2);
  await page.mouse.down();
  await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2 + 12, { steps: 4 });
  await page.mouse.move(t.x + t.width / 2, y, { steps: 12 });
  await page.mouse.up();
}
