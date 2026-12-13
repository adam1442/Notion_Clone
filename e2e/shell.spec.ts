import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addChild, boot, createRootPage, dragRow, item, row, treeNames } from './helpers';

test.describe('first run & pages', () => {
  test('seeds a Welcome page in the active language and opens it', async ({ page }) => {
    await boot(page);
    await expect(item(page, 'Welcome to Daftar')).toBeVisible();
    await expect(item(page, 'Getting started')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Page title' })).toHaveValue(
      'Welcome to Daftar',
    );
    await expect(page).toHaveURL(/#\/p\/.+/);
  });

  test('seeds Persian content by default', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('tree').waitFor();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(item(page, 'به دفتر خوش آمدید')).toBeVisible();
  });

  test('creates nested pages, renames inline, and keeps everything after reload', async ({
    page,
  }) => {
    await boot(page);
    await createRootPage(page, 'Projects');
    await addChild(page, 'Projects', 'Roadmap');
    await expect(item(page, 'Roadmap')).toHaveAttribute('aria-level', '2');

    // Inline rename with F2, committed with Enter.
    await item(page, 'Roadmap').focus();
    await page.keyboard.press('F2');
    const rename = page.getByRole('textbox', { name: 'Page name' });
    await expect(rename).toBeFocused();
    await rename.fill('Plan');
    await page.keyboard.press('Enter');
    await expect(item(page, 'Plan')).toBeVisible();
    await expect(item(page, 'Plan')).toBeFocused();

    // Rename via double-click, cancelled with Escape.
    await row(page, 'Plan').dblclick();
    await page.getByRole('textbox', { name: 'Page name' }).fill('Discarded');
    await page.keyboard.press('Escape');
    await expect(item(page, 'Plan')).toBeVisible();

    await page.waitForTimeout(500); // let the 300ms debounced writes land
    await page.reload();
    await page.getByRole('tree').waitFor();
    await expect(item(page, 'Projects')).toBeVisible();
    await expect(item(page, 'Plan')).toHaveAttribute('aria-level', '2');
  });

  test('drag & drop re-parents and re-orders with drop indicators', async ({ page }) => {
    await boot(page);
    await createRootPage(page, 'Alpha');
    await createRootPage(page, 'Beta');
    await createRootPage(page, 'Gamma');

    // Inside: Beta becomes a child of Alpha.
    await dragRow(page, row(page, 'Beta'), row(page, 'Alpha'), 'inside');
    await expect(item(page, 'Beta')).toHaveAttribute('aria-level', '2');

    // Before: Gamma goes above Alpha (top-level re-order).
    await dragRow(page, row(page, 'Gamma'), row(page, 'Alpha'), 'before');
    const names = await treeNames(page);
    expect(names.indexOf('Gamma')).toBeLessThan(names.indexOf('Alpha'));
    await expect(item(page, 'Gamma')).toHaveAttribute('aria-level', '1');

    // Persisted.
    await page.waitForTimeout(300);
    await page.reload();
    await page.getByRole('tree').waitFor();
    await expect(item(page, 'Beta')).toHaveAttribute('aria-level', '2');
  });

  test('a page cannot be dropped into its own descendant', async ({ page }) => {
    await boot(page);
    await createRootPage(page, 'Parent');
    await addChild(page, 'Parent', 'Child');
    await dragRow(page, row(page, 'Parent'), row(page, 'Child'), 'inside');
    await expect(item(page, 'Parent')).toHaveAttribute('aria-level', '1');
    await expect(page.getByText('A page cannot be moved inside itself.').first()).toBeVisible();
  });

  test('keyboard: arrows, type-ahead, Alt+Shift moves with live announcements', async ({
    page,
  }) => {
    await boot(page);
    await createRootPage(page, 'Apple');
    await createRootPage(page, 'Banana');
    await createRootPage(page, 'Cherry');

    await item(page, 'Apple').focus();
    await page.keyboard.press('ArrowDown');
    await expect(item(page, 'Banana')).toBeFocused();
    await page.keyboard.press('End');
    await expect(item(page, 'Cherry')).toBeFocused();
    await page.keyboard.press('Home');
    await expect(item(page, 'Welcome to Daftar')).toBeFocused();
    await page.keyboard.type('ch');
    await expect(item(page, 'Cherry')).toBeFocused();

    // Reorder: Cherry above Banana.
    await page.keyboard.press('Alt+Shift+ArrowUp');
    const live = page.locator('div.sr-only[role="status"]');
    await expect(live).toContainText('Cherry moved to position 3 of 4');
    const names = await treeNames(page);
    expect(names.indexOf('Cherry')).toBeLessThan(names.indexOf('Banana'));
    await expect(item(page, 'Cherry')).toBeFocused();

    // Indent under the previous sibling (Apple), then outdent again.
    await item(page, 'Banana').focus();
    await page.keyboard.press('Alt+Shift+ArrowRight');
    await expect(item(page, 'Banana')).toHaveAttribute('aria-level', '2');
    await expect(live).toContainText('Banana moved inside');
    await page.keyboard.press('Alt+Shift+ArrowLeft');
    await expect(item(page, 'Banana')).toHaveAttribute('aria-level', '1');
    await expect(live).toContainText('Banana moved to the top level');
  });

  test('keyboard: ArrowRight/Left expand and collapse, * expands siblings', async ({ page }) => {
    await boot(page);
    await createRootPage(page, 'Docs');
    await addChild(page, 'Docs', 'Guide');
    await item(page, 'Docs').focus();
    await page.keyboard.press('ArrowLeft'); // collapse
    await expect(item(page, 'Docs')).toHaveAttribute('aria-expanded', 'false');
    await expect(item(page, 'Guide')).toHaveCount(0);
    await page.keyboard.press('ArrowRight'); // expand
    await expect(item(page, 'Docs')).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('ArrowRight'); // into first child
    await expect(item(page, 'Guide')).toBeFocused();
    await page.keyboard.press('ArrowLeft'); // back to parent
    await expect(item(page, 'Docs')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await item(page, 'Welcome to Daftar').focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('*');
    await expect(item(page, 'Welcome to Daftar')).toHaveAttribute('aria-expanded', 'true');
    await expect(item(page, 'Docs')).toHaveAttribute('aria-expanded', 'true');
  });
});

test.describe('trash', () => {
  test('moves to trash with descendants, restores, and deletes permanently after confirmation', async ({
    page,
  }) => {
    await boot(page);
    await createRootPage(page, 'Doomed');
    await addChild(page, 'Doomed', 'Kid');

    await row(page, 'Doomed').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Move to trash' }).click();
    await expect(item(page, 'Doomed')).toHaveCount(0);
    await expect(item(page, 'Kid')).toHaveCount(0);

    await page.getByRole('button', { name: /^Trash/ }).click();
    await expect(page.getByRole('group', { name: /Actions for Doomed/ })).toBeVisible();
    await page
      .getByRole('group', { name: /Actions for Doomed/ })
      .getByRole('button', { name: 'Restore' })
      .click();
    await expect(item(page, 'Doomed')).toBeVisible();
    await item(page, 'Doomed').focus();
    await page.keyboard.press('ArrowRight');
    await expect(item(page, 'Kid')).toBeVisible();

    // Delete forever needs confirmation.
    await item(page, 'Doomed').focus();
    await page.keyboard.press('Delete');
    await expect(item(page, 'Doomed')).toHaveCount(0);
    await page
      .getByRole('group', { name: /Actions for Doomed/ })
      .getByRole('button', { name: 'Delete permanently' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Delete permanently?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('group', { name: /Actions for Doomed/ })).toBeVisible();
    await page
      .getByRole('group', { name: /Actions for Doomed/ })
      .getByRole('button', { name: 'Delete permanently' })
      .click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete permanently' }).click();
    await expect(page.getByRole('group', { name: /Actions for Doomed/ })).toHaveCount(0);

    await page.reload();
    await page.getByRole('tree').waitFor();
    await expect(item(page, 'Doomed')).toHaveCount(0);
  });

  test('favorites appear in the sidebar and duplicate creates a deep copy', async ({ page }) => {
    await boot(page);
    await row(page, 'Welcome to Daftar').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Add to favorites' }).click();
    await expect(
      page
        .getByRole('region', { name: 'Favorites' })
        .getByRole('link', { name: /Welcome to Daftar/ }),
    ).toBeVisible();

    await row(page, 'Welcome to Daftar').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Duplicate' }).click();
    await expect(item(page, 'Welcome to Daftar (copy)')).toBeVisible();
  });
});

test.describe('settings, direction & theme', () => {
  test('RTL by default mirrors the layout; switching to English flips it', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('tree').waitFor();
    const html = page.locator('html');
    await expect(html).toHaveAttribute('dir', 'rtl');
    const sidebar = await page.getByRole('complementary').boundingBox();
    const main = await page.getByRole('main').boundingBox();
    expect(sidebar && main && sidebar.x > main.x).toBe(true); // sidebar on the right
    await page.screenshot({ path: 'test-results/shell-rtl.png' });

    await page.getByRole('button', { name: 'تنظیمات' }).click();
    await page.getByRole('radio', { name: 'English' }).click();
    await expect(html).toHaveAttribute('dir', 'ltr');
    await expect(html).toHaveAttribute('lang', 'en');
    await page.keyboard.press('Escape');
    const sidebar2 = await page.getByRole('complementary').boundingBox();
    const main2 = await page.getByRole('main').boundingBox();
    expect(sidebar2 && main2 && sidebar2.x < main2.x).toBe(true); // sidebar on the left
    await page.screenshot({ path: 'test-results/shell-ltr.png' });

    await page.reload();
    await expect(html).toHaveAttribute('dir', 'ltr'); // persisted
  });

  test('theme, accent, calendar and digits apply instantly and persist across reloads', async ({
    page,
  }) => {
    await boot(page);
    const html = page.locator('html');
    await page.getByRole('button', { name: 'Settings' }).click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    await dialog.getByRole('radio', { name: 'Dark' }).click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await dialog.getByRole('radio', { name: 'Rose' }).click();
    await expect(html).toHaveAttribute('data-accent', 'rose');
    await dialog.getByRole('radio', { name: 'Compact' }).click();
    await expect(html).toHaveAttribute('data-density', 'compact');
    await dialog.getByRole('radio', { name: 'Jalali' }).click();
    await dialog.getByRole('radio', { name: /Persian/ }).click();
    await page.screenshot({ path: 'test-results/settings-dark.png' });
    await page.keyboard.press('Escape');
    await expect(page.getByText(/Last edited .*[۰-۹]/)).toBeVisible();

    await page.reload();
    // Applied before first paint, not after React hydrates.
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(html).toHaveAttribute('data-accent', 'rose');
    await page.getByRole('tree').waitFor();
    await expect(page.getByText(/Last edited .*[۰-۹]/)).toBeVisible();
  });

  test('theme is applied before first paint (no flash)', async ({ page }) => {
    await boot(page, { theme: 'dark' });
    const probe = await page.evaluate(() => ({
      theme: document.documentElement.dataset['theme'],
      bg: getComputedStyle(document.body).backgroundColor,
    }));
    expect(probe.theme).toBe('dark');
    expect(probe.bg).toBe('rgb(21, 20, 19)');
  });

  test('sidebar: Ctrl+\\ toggles, width is resizable by keyboard and remembered', async ({
    page,
  }) => {
    await boot(page);
    const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
    await expect(sidebar).toBeVisible();
    await page.keyboard.press('Control+\\');
    await expect(sidebar).toBeHidden();
    await page.getByRole('button', { name: 'Open sidebar' }).click();
    await expect(sidebar).toBeVisible();

    const splitter = page.getByRole('separator', { name: 'Resize sidebar' });
    await splitter.focus();
    const before = Number(await splitter.getAttribute('aria-valuenow'));
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(splitter).toHaveAttribute('aria-valuenow', String(before + 32));
    await page.keyboard.press('End');
    await expect(splitter).toHaveAttribute('aria-valuenow', '420');

    await page.waitForTimeout(500);
    await page.reload();
    await expect(page.getByRole('separator', { name: 'Resize sidebar' })).toHaveAttribute(
      'aria-valuenow',
      '420',
    );
  });

  test('sidebar splitter drags with the pointer', async ({ page }) => {
    await boot(page);
    const splitter = page.getByRole('separator', { name: 'Resize sidebar' });
    const box = await splitter.boundingBox();
    if (!box) throw new Error('no splitter');
    const before = Number(await splitter.getAttribute('aria-valuenow'));
    await page.mouse.move(box.x + 3, box.y + 100);
    await page.mouse.down();
    await page.mouse.move(box.x + 63, box.y + 100, { steps: 6 });
    await page.mouse.up();
    expect(Number(await splitter.getAttribute('aria-valuenow'))).toBe(Math.min(420, before + 60));
  });

  test('page icon picker and title Enter focuses the body', async ({ page }) => {
    await boot(page);
    await createRootPage(page, 'Iconic');
    await page.getByRole('button', { name: 'Add icon' }).click();
    await page
      .getByRole('dialog', { name: 'Choose an icon' })
      .getByRole('button', { name: '😀' })
      .click();
    await expect(row(page, 'Iconic')).toContainText('😀');
    await page.getByRole('textbox', { name: 'Page title' }).press('Enter');
    await expect(page.getByRole('textbox', { name: /^Content of/ })).toBeFocused();
  });
});

test.describe('accessibility (axe, real browser)', () => {
  const scan = (page: Page) =>
    new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
      .analyze();

  // With a modal open the page behind it is `inert` by design, so page-level rules about the
  // document's landmarks/headings do not apply to it. Everything else is still enforced.
  const scanModal = (page: Page) =>
    new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
      .disableRules(['landmark-one-main', 'page-has-heading-one', 'region'])
      .analyze();

  for (const theme of ['light', 'dark'] as const) {
    test(`shell has no violations (${theme})`, async ({ page }) => {
      await boot(page, { theme });
      expect((await scan(page)).violations).toEqual([]);
    });
  }

  test('shell has no violations in Persian/RTL', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('tree').waitFor();
    expect((await scan(page)).violations).toEqual([]);
  });

  test('dialogs and menus have no violations', async ({ page }) => {
    await boot(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    expect((await scanModal(page)).violations).toEqual([]);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /^Search/ }).click();
    await expect(page.getByRole('dialog', { name: 'Search' })).toBeVisible();
    expect((await scanModal(page)).violations).toEqual([]);
    await page.keyboard.press('Escape');

    await row(page, 'Welcome to Daftar').click({ button: 'right' });
    await expect(page.getByRole('menu')).toBeVisible();
    expect((await scanModal(page)).violations).toEqual([]);
    await page.keyboard.press('Escape');

    await row(page, 'Welcome to Daftar').hover();
    await item(page, 'Welcome to Daftar')
      .getByRole('button', { name: 'More actions' })
      .first()
      .click();
    await expect(page.getByRole('menu')).toBeVisible();
    expect((await scanModal(page)).violations).toEqual([]);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Change icon' }).click();
    await expect(page.getByRole('dialog', { name: 'Choose an icon' })).toBeVisible();
    expect((await scanModal(page)).violations).toEqual([]);
  });
});

test('works offline after the first load (PWA)', async ({ page, context }) => {
  await boot(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // Wait until the page is controlled by the service worker.
  await page
    .waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
      timeout: 15_000,
    })
    .catch(async () => {
      await page.reload();
    });
  await createRootPage(page, 'Offline note');
  await page.waitForTimeout(500);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('tree').waitFor();
  await expect(item(page, 'Offline note')).toBeVisible();
});
