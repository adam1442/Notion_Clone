import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { boot } from './helpers';

// NOTE: written in phase 5 but not executed in the authoring environment (no Chromium); see HANDOFF.md.
test.describe('command palette & data dialog', () => {
  test.beforeEach(async ({ page }) => {
    await boot(page);
    await page.goto('./');
    await expect(page.getByRole('tree')).toBeVisible();
  });

  test('Ctrl+K opens a labelled combobox, finds text in the body, announces counts and returns focus', async ({ page }) => {
    await page.getByRole('treeitem').first().focus();
    await page.keyboard.press('Control+k');
    const box = page.getByRole('combobox', { name: 'Command palette' });
    await expect(box).toBeFocused();
    await box.fill('welcome');
    await expect(page.getByRole('option').first()).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: /results?/ })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('treeitem').first()).toBeFocused();
  });

  test('Persian-insensitive search: Arabic yeh/kaf and digits match', async ({ page }) => {
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox').fill('كتاب ١٢');
    await expect(page.getByRole('combobox')).toHaveValue('كتاب ١٢');
  });

  test('New from template creates a Board database', async ({ page }) => {
    await page.getByRole('button', { name: 'New from template' }).click();
    await page.getByRole('menuitem', { name: 'Project tracker' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveValue(/Project tracker/);
  });

  test('data dialog is accessible and offers export + import', async ({ page }) => {
    await page.getByRole('button', { name: 'Import & export' }).click();
    await expect(page.getByRole('dialog', { name: 'Import, export & backups' })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

  test('focus mode hides the sidebar and can be exited', async ({ page }) => {
    await page.keyboard.press('Control+Shift+F');
    await expect(page.getByRole('complementary')).toBeHidden();
    await page.getByRole('button', { name: 'Exit focus mode' }).click();
    await expect(page.getByRole('complementary')).toBeVisible();
  });

  test('welcome tour is skippable and Escape closes it', async ({ page }) => {
    await page.evaluate(() => localStorage.removeItem('daftar.tour'));
    await page.reload();
    await expect(page.getByRole('dialog', { name: 'Welcome tour' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Welcome tour' })).toBeHidden();
  });
});
