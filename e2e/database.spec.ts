import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { generateNKeysBetween } from '../src/core/lib/fractionalIndex';
import { boot } from './helpers';

async function createDatabase(page: Page, title: string): Promise<string> {
  await page.getByRole('button', { name: 'New table database' }).click();
  const input = page.getByRole('textbox', { name: 'Page title' });
  await input.waitFor();
  await input.fill(title);
  await page.getByRole('grid').waitFor();
  const id = new URL(page.url()).hash.split('/').pop() ?? '';
  expect(id).not.toBe('');
  return id;
}

const cell = (page: Page, r: number, c: number) => page.locator(`[data-cell="${r}:${c}"]`);

/** Seeding script: writes row pages straight into IndexedDB (the app's own storage), then reloads. */
async function seedRows(page: Page, databaseId: string, count: number): Promise<void> {
  const orders = generateNKeysBetween(null, null, count);
  const rows = Array.from({ length: count }, (_, i) => ({
    id: `seed${i}`,
    parentId: databaseId,
    kind: 'page',
    title: `Item ${(i * 7919) % count}`,
    icon: null,
    cover: null,
    order: orders[i],
    content: null,
    props: {},
    isFavorite: false,
    archivedAt: null,
    createdAt: 1_700_000_000_000 + i,
    updatedAt: 1_700_000_000_000 + i,
  }));
  await page.evaluate(async (records) => {
    const request = indexedDB.open('daftar');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('pages', 'readwrite');
      const store = tx.objectStore('pages');
      for (const record of records) store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, rows);
  await page.reload();
  await page.getByRole('grid').waitFor();
}

test.describe('databases', () => {
  test('create a database, add and edit rows, and keep everything after reload', async ({
    page,
  }) => {
    await boot(page);
    await createDatabase(page, 'Tasks');
    await page.getByRole('button', { name: 'New', exact: true }).click();
    await page.keyboard.type('Write docs');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('gridcell', { name: 'Write docs', exact: true })).toBeVisible();

    // Status cell: open with the keyboard, pick "In progress".
    await cell(page, 0, 4).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('option', { name: 'In progress' }).click();
    await expect(cell(page, 0, 4)).toContainText('In progress');

    await page.reload();
    await page.getByRole('grid').waitFor();
    await expect(page.getByRole('gridcell', { name: 'Write docs', exact: true })).toBeVisible();
    await expect(cell(page, 0, 4)).toContainText('In progress');
    // Rows are hidden from the sidebar tree; the database itself is listed.
    await expect(page.getByRole('treeitem', { name: 'Tasks', exact: true })).toBeVisible();
    await expect(page.getByRole('treeitem', { name: 'Write docs' })).toHaveCount(0);
  });

  test('keyboard-only workflow: navigate, edit, add rows, delete and undo', async ({ page }) => {
    await boot(page);
    await createDatabase(page, 'Keys');
    await page.getByRole('button', { name: 'New', exact: true }).click();
    await page.keyboard.type('One');
    await page.keyboard.press('Enter');
    await cell(page, 0, 1).focus();
    await page.keyboard.press('Control+Enter');
    await page.keyboard.type('Two');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('gridcell', { name: 'Two', exact: true })).toBeVisible();

    await cell(page, 0, 1).focus();
    await page.keyboard.press('ArrowDown');
    await expect(cell(page, 1, 1)).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(cell(page, 1, 2)).toBeFocused();
    await page.keyboard.press('Home');
    await expect(cell(page, 1, 0)).toBeFocused();
    await page.keyboard.press('Delete'); // deletes the focused row (selection column)
    await expect(page.getByRole('gridcell', { name: 'Two', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
    await expect(page.getByRole('gridcell', { name: 'Two', exact: true })).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect(page.getByRole('gridcell', { name: 'Two', exact: true })).toHaveCount(0);
  });

  test('pastes tab-separated spreadsheet data into the grid', async ({ page }) => {
    await boot(page);
    await createDatabase(page, 'Paste');
    await page.getByRole('button', { name: 'New', exact: true }).click();
    await page.keyboard.type('Seed');
    await page.keyboard.press('Enter');
    await cell(page, 0, 1).focus();
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.setData(
        'text/plain',
        'Alpha\turgent, home\t2024-05-03\tDone\nBeta\twork\t\tIn progress',
      );
      document.activeElement?.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      );
    });
    await expect(page.getByRole('gridcell', { name: 'Alpha', exact: true })).toBeVisible();
    await expect(page.getByRole('gridcell', { name: 'Beta', exact: true })).toBeVisible();
    await expect(cell(page, 0, 2)).toContainText('urgent');
    await expect(cell(page, 0, 4)).toContainText('Done');
    await expect(cell(page, 1, 4)).toContainText('In progress');
    await page.keyboard.press('Control+z'); // the whole paste is one undo step
    await expect(page.getByRole('gridcell', { name: 'Alpha', exact: true })).toHaveCount(0);
    await expect(page.getByRole('gridcell', { name: 'Seed', exact: true })).toBeVisible();
  });

  test('1,000 rows: virtualised rendering, sort and filter stay responsive', async ({ page }) => {
    await boot(page);
    const id = await createDatabase(page, 'Big');
    await seedRows(page, id, 1000);
    const grid = page.getByRole('grid');
    await expect(grid).toHaveAttribute('aria-rowcount', '1003');
    const rendered = await page.locator('[role="row"][data-index]').count();
    expect(rendered).toBeGreaterThan(5);
    expect(rendered).toBeLessThan(80); // only the visible window is in the DOM

    await page.evaluate(() => {
      (window as unknown as { __longTasks: number[] }).__longTasks = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          (window as unknown as { __longTasks: number[] }).__longTasks.push(entry.duration);
      }).observe({ entryTypes: ['longtask'] });
    });

    const started = Date.now();
    await page.getByRole('button', { name: 'Column settings: Name' }).click();
    await page.getByRole('button', { name: 'Sort ascending' }).click();
    await expect(page.getByRole('columnheader', { name: /Name/ })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    const sortMs = Date.now() - started;
    console.info(`[perf] UI sort of 1,000 rows: ${sortMs} ms`);
    expect(sortMs).toBeLessThan(1500);

    await page.getByRole('button', { name: /^Filter/ }).click();
    await page.getByRole('button', { name: 'Add filter' }).click();
    await page.getByRole('textbox', { name: 'Value' }).fill('99');
    await page.getByRole('textbox', { name: 'Value' }).press('Enter');
    await expect(grid).not.toHaveAttribute('aria-rowcount', '1003');
    await page.keyboard.press('Escape');

    // Scrolling the virtual window keeps focus handling intact.
    await cell(page, 0, 1).focus();
    await page.keyboard.press('Control+End');
    await expect(page.locator('[data-cell][data-active]')).toHaveCount(1);
    const longTasks = await page.evaluate(
      () => (window as unknown as { __longTasks: number[] }).__longTasks,
    );
    expect(Math.max(0, ...longTasks)).toBeLessThan(250);
  });

  test('row peek: opens as a dialog, edits the title, and returns focus to the grid', async ({
    page,
  }) => {
    await boot(page);
    await createDatabase(page, 'Peek');
    await page.getByRole('button', { name: 'New', exact: true }).click();
    await page.keyboard.type('Peeky');
    await page.keyboard.press('Enter');
    await cell(page, 0, 0).focus();
    await page.keyboard.press('Enter'); // selection column: open the row
    const dialog = page.getByRole('dialog', { name: 'Row details' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('textbox', { name: 'Row title' })).toHaveValue('Peeky');
    await dialog.getByRole('textbox', { name: 'Row title' }).fill('Peeked');
    await dialog.getByRole('textbox', { name: 'Row title' }).press('Enter');
    const results = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('gridcell', { name: 'Peeked', exact: true })).toBeVisible();
    await expect(cell(page, 0, 0)).toBeFocused();
  });

  test('inline database block from the slash menu, persisted across reload', async ({ page }) => {
    await boot(page);
    const editor = page.locator('.ProseMirror').first();
    await editor.click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('/database');
    await page.getByRole('option', { name: /Table database/ }).click();
    await expect(page.getByRole('textbox', { name: 'Database title' })).toBeVisible();
    await expect(page.getByRole('grid')).toBeVisible();
    await page.getByRole('textbox', { name: 'Database title' }).fill('Inline DB');
    await page.getByRole('button', { name: 'New', exact: true }).click();
    await page.keyboard.type('Embedded row');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('gridcell', { name: 'Embedded row', exact: true })).toBeVisible();
    await page.waitForTimeout(700); // editor autosave debounce
    await page.reload();
    await expect(page.getByRole('textbox', { name: 'Database title' })).toHaveValue('Inline DB');
    await expect(page.getByRole('gridcell', { name: 'Embedded row', exact: true })).toBeVisible();
  });

  test('axe: no violations on a populated database (light and dark)', async ({ page }) => {
    await boot(page);
    await createDatabase(page, 'Audit');
    await page.getByRole('button', { name: 'New', exact: true }).click();
    await page.keyboard.type('Row');
    await page.keyboard.press('Enter');
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => (document.documentElement.dataset['theme'] = value), theme);
      const results = await new AxeBuilder({ page }).include('[role="tabpanel"]').analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
    }
  });
});
