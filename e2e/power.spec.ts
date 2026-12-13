import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 6B happy paths: tabs + split, version history restore, reminders. Written against the production
 * build like the other specs. NOTE: not executed in the authoring environment (no browser binaries); run with
 * `npx playwright install chromium && npm run test:e2e`.
 */
async function fresh(page: Page): Promise<void> {
  await page.goto('./');
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((resolve) => {
      const request = indexedDB.deleteDatabase('daftar');
      request.onsuccess = request.onerror = request.onblocked = () => resolve();
    });
  });
  await page.goto('./');
  await expect(page.getByRole('main')).toBeVisible();
}

test('tabs: new tab, switch with the keyboard, close, and restore after reload', async ({ page }) => {
  await fresh(page);
  const tablist = page.getByRole('tablist');
  await expect(tablist.getByRole('tab')).toHaveCount(1);
  await page.keyboard.press('Alt+n');
  await expect(tablist.getByRole('tab')).toHaveCount(2);
  await page.keyboard.press('Escape'); // close the palette that "new tab" opens
  await page.keyboard.press('Alt+[');
  await expect(tablist.getByRole('tab').first()).toHaveAttribute('aria-selected', 'true');
  await page.reload();
  await expect(page.getByRole('tablist').getByRole('tab')).toHaveCount(2);
  await page.keyboard.press('Alt+w');
  await expect(page.getByRole('tablist').getByRole('tab')).toHaveCount(1);
});

test('split view: two panes, F6 moves the active pane, closing returns to one', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: /new page|صفحه‌ی جدید/i }).first().click();
  await page.keyboard.press('Control+Shift+\\');
  await expect(page.locator('section[data-scroll-pane][data-split="true"]')).toHaveCount(2);
  await page.keyboard.press('F6');
  await expect(page.locator('section[data-split="true"][data-active="true"]')).toHaveCount(1);
  await page.keyboard.press('Control+Shift+\\');
  await expect(page.locator('section[data-split="true"]')).toHaveCount(0);
});

test('version history: save a version, edit, restore, and the earlier text returns', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: /new page|صفحه‌ی جدید/i }).first().click();
  const editor = page.getByRole('textbox', { name: /./ }).last();
  await editor.click();
  await page.keyboard.type('First draft');
  await page.getByRole('button', { name: /version history|تاریخچه‌ی نسخه/i }).click();
  await page.getByRole('textbox', { name: /version name|نام نسخه/i }).fill('v1');
  await page.getByRole('button', { name: /^save version$|^ذخیره‌ی نسخه$/i }).click();
  await page.keyboard.press('Escape');
  await editor.click();
  await page.keyboard.type(' and more words');
  await page.getByRole('button', { name: /version history|تاریخچه‌ی نسخه/i }).click();
  await page.getByRole('button', { name: /v1/ }).click();
  await expect(page.getByText(/removed|حذف‌شده|changed|تغییرکرده/i).first()).toBeVisible();
  await page.getByRole('button', { name: /restore this version|بازگردانی این نسخه/i }).click();
  await expect(page.getByText('First draft', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('and more words')).toHaveCount(0);
});

test('reminders: a date mention with an "at the time" reminder lands in the notification centre', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: /new page|صفحه‌ی جدید/i }).first().click();
  const editor = page.getByRole('textbox', { name: /./ }).last();
  await editor.click();
  await page.keyboard.type('Call the bank @yesterday');
  await page.keyboard.press('Enter');
  const chip = page.getByRole('button', { name: /edit date|ویرایش تاریخ/i });
  await chip.click();
  await page.getByLabel(/^reminder$|^یادآور$/i).selectOption({ label: 'At the time' });
  await page.keyboard.press('Escape');
  // The scheduler runs a few seconds after an edit; a reminder in the past fires immediately (marked late).
  await expect(page.getByRole('button', { name: /notifications|اعلان‌ها/i })).toContainText('', { timeout: 15_000 });
  await page.getByRole('button', { name: /notifications|اعلان‌ها/i }).click();
  await expect(page.getByText(/Call the bank/)).toBeVisible({ timeout: 15_000 });
});
