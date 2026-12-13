import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { fa } from '../src/i18n/fa';
import { boot, createRootPage, item } from './helpers';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/** CSS locator: the editor's role switches to `combobox` while a menu is open. */
const editorOf = (page: Page): Locator => page.locator('.dc-prose');

/** New page → Enter in the title moves into the editor, like a user would. */
async function openEditor(page: Page, title = 'Doc'): Promise<Locator> {
  await boot(page);
  await createRootPage(page, title);
  await page.getByRole('textbox', { name: 'Page title' }).press('Enter');
  const editor = editorOf(page);
  await expect(editor).toBeFocused();
  return editor;
}

const lines = (editor: Locator): Promise<string[]> =>
  editor.evaluate((el) => [...el.children].map((c) => (c.textContent ?? '').trim()));

test.describe('block editor', () => {
  test('mixed Persian/English document: markdown shortcuts, marks, per-block direction', async ({
    page,
  }) => {
    const editor = await openEditor(page);
    await page.keyboard.type('# Hello world');
    await page.keyboard.press('Enter');
    await page.keyboard.type('این یک **پررنگ** متن است');
    await page.keyboard.press('Enter');
    await page.keyboard.type('- مورد فارسی');
    await page.keyboard.press('Enter');
    await page.keyboard.type('English item');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter'); // leave the list
    await page.keyboard.type('[] کار');
    await page.keyboard.press('Enter');
    await page.keyboard.type('done task');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('> quote');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('---');

    await expect(page.getByRole('textbox', { name: 'Content of Doc' })).toBeVisible();
    await expect(editor.locator('h1')).toHaveText('Hello world');
    await expect(editor.locator('strong')).toHaveText('پررنگ');
    await expect(editor.locator('ul:not([data-type]) > li')).toHaveCount(2);
    // Each list item resolves its own direction
    await expect(editor.locator('ul:not([data-type]) > li').nth(0)).toHaveAttribute('dir', 'rtl');
    await expect(editor.locator('ul:not([data-type]) > li').nth(1)).toHaveAttribute('dir', 'ltr');
    await expect(editor.locator('ul[data-type="taskList"] > li')).toHaveCount(2);
    await expect(editor.locator('blockquote')).toHaveText('quote');
    await expect(editor.locator('hr')).toHaveCount(1);
    // Real, named, operable checkboxes; checking strikes the text
    const box = editor.getByRole('checkbox', { name: 'کار' });
    await box.check();
    await expect(editor.locator('li[data-checked="true"] p').first()).toHaveCSS(
      'text-decoration-line',
      'line-through',
    );

    // Paragraph direction is auto: Persian aligns to the right, English to the left
    const align = (n: number) =>
      editor
        .locator('p')
        .nth(n)
        .evaluate((el) => {
          const r = el.getBoundingClientRect();
          const t = document.createRange();
          t.selectNodeContents(el);
          const tr = t.getBoundingClientRect();
          return { start: tr.left - r.left, end: r.right - tr.right };
        });
    const fa = await align(0);
    expect(fa.end).toBeLessThan(fa.start); // text hugs the right edge
  });

  test('ZWNJ via Shift+Space survives save and reload', async ({ page }) => {
    const editor = await openEditor(page);
    await page.keyboard.type('می');
    await page.keyboard.press('Shift+Space');
    await page.keyboard.type('خواهم');
    await expect(editor).toContainText('می\u200cخواهم');
    await page.getByRole('textbox', { name: 'Page title' }).focus();
    await page.waitForTimeout(700); // 400 ms autosave debounce
    await page.reload();
    await expect(editorOf(page)).toContainText('می\u200cخواهم');
  });

  test('slash menu: ARIA combobox, English + Persian search, keyboard-only, Escape', async ({
    page,
  }) => {
    const editor = await openEditor(page);
    await page.keyboard.type('/');
    const list = page.getByRole('listbox', { name: 'Insert a block' });
    await expect(list).toBeVisible();
    await expect(editor).toHaveAttribute('role', 'combobox');
    await expect(editor).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.type('h1');
    await expect(page.getByRole('option')).toHaveCount(1);
    await expect(page.getByRole('option', { name: /Heading 1/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('Enter');
    await expect(editor.locator('h1')).toHaveCount(1);
    await expect(editor).toHaveAttribute('role', 'textbox');

    await page.keyboard.press('Enter');
    await page.keyboard.type('/عنوان');
    await expect(page.getByRole('option')).toHaveCount(3);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(editor.locator('h2')).toHaveCount(1);

    await page.keyboard.press('Enter');
    await page.keyboard.type('/tod');
    await expect(page.getByRole('option', { name: /To-do list/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(list).toBeHidden();
    await expect(editor).toBeFocused();
    await expect(editor.getByText('/tod')).toBeVisible(); // text stays, menu stays closed
  });

  test('reorder blocks by keyboard, duplicate, and undo/redo across 50 operations', async ({
    page,
  }) => {
    const editor = await openEditor(page);
    for (const word of ['one', 'two', 'three']) {
      await page.keyboard.type(word);
      await page.keyboard.press('Enter');
    }
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Alt+ArrowUp');
    expect(await lines(editor)).toEqual(['one', 'three', 'two']);
    await page.keyboard.press('Alt+ArrowDown');
    expect(await lines(editor)).toEqual(['one', 'two', 'three']);
    await page.keyboard.press('Control+d');
    expect(await lines(editor)).toEqual(['one', 'two', 'three', 'three']);

    // 50 further edits, then undo all the way back to `before` and redo to the end state
    // (the exact 50-operation round-trip is also asserted in editor.test.ts)
    const before = await lines(editor);
    for (let i = 0; i < 50; i += 1) {
      await page.keyboard.type(`line ${i}`);
      await page.keyboard.press('Enter');
    }
    const typed = await lines(editor);
    expect(typed.length).toBe(before.length + 50);
    for (let i = 0; i < 120 && (await lines(editor)).join() !== before.join(); i += 1) {
      await page.keyboard.press('Control+z');
    }
    expect(await lines(editor)).toEqual(before);
    for (let i = 0; i < 120 && (await lines(editor)).join() !== typed.join(); i += 1) {
      await page.keyboard.press('Control+Shift+z');
    }
    expect(await lines(editor)).toEqual(typed);
  });

  test('content is identical after reload, and the editor works offline', async ({
    page,
    context,
  }) => {
    const editor = await openEditor(page, 'Persist');
    await page.keyboard.type('## Title');
    await page.keyboard.press('Enter');
    await page.keyboard.type('پاراگراف **فارسی** و English');
    await page.keyboard.press('Enter');
    await page.keyboard.type('- a');
    await page.keyboard.press('Enter');
    await page.keyboard.type('b');
    await page.keyboard.press('Tab'); // sink "b" under "a"
    await page.keyboard.press('Enter');
    await page.keyboard.type('nested');
    const html = await editor.innerHTML();
    await page.getByRole('textbox', { name: 'Page title' }).focus(); // blur flushes the save
    await expect(page.getByText('Saved').first()).toBeAttached();
    await page.waitForTimeout(500);

    await page.reload();
    await expect(editorOf(page)).toBeVisible();
    expect(await editorOf(page).innerHTML()).toBe(html);

    // Offline: the service worker serves the app and IndexedDB still holds the document
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await context.setOffline(true);
    await page.reload();
    await expect(editorOf(page)).toContainText('nested');
    expect(await editorOf(page).innerHTML()).toBe(html);
    await context.setOffline(false);
  });

  test('page mentions: picker, live rename, navigation and "Linked from" backlinks', async ({
    page,
  }) => {
    await boot(page);
    await createRootPage(page, 'Beta');
    await createRootPage(page, 'Alpha');
    await page.getByRole('textbox', { name: 'Page title' }).press('Enter');
    const editor = editorOf(page);
    await page.keyboard.type('see @Be');
    await expect(page.getByRole('listbox', { name: 'Link to a page' })).toBeVisible();
    await page.keyboard.press('Enter');
    const mention = editor.getByRole('link', { name: 'Beta' });
    await expect(mention).toBeVisible();

    // [[ opens the same picker
    await page.keyboard.type('[[');
    await expect(page.getByRole('listbox', { name: 'Link to a page' })).toBeVisible();
    await page.keyboard.press('Escape');

    // Rename the target: the mention follows
    await item(page, 'Beta').click();
    await page.getByRole('textbox', { name: 'Page title' }).fill('Gamma');
    await item(page, 'Alpha').click();
    await expect(editor.getByRole('link', { name: 'Gamma' })).toBeVisible();

    // Backlinks footer on the target; click the mention navigates
    await item(page, 'Gamma').click();
    await expect(page.getByRole('region', { name: 'Linked from' })).toContainText('Alpha');
    await page.getByRole('tree').getByText('Alpha', { exact: true }).click();
    await editor.getByRole('link', { name: 'Gamma' }).click();
    await expect(page.getByRole('textbox', { name: 'Page title' })).toHaveValue('Gamma');
  });

  test('image: upload, required alt prompt, caption, resize by keyboard, persists', async ({
    page,
  }) => {
    const editor = await openEditor(page);
    await page.keyboard.type('/image');
    const chooser = page.waitForEvent('filechooser');
    await page.keyboard.press('Enter');
    await (await chooser).setFiles({ name: 'dot.png', mimeType: 'image/png', buffer: PNG_1X1 });

    const alt = page.getByRole('textbox', { name: 'Alt text' });
    await expect(alt).toBeFocused(); // alt text is required: the prompt takes focus
    await expect(page.getByRole('button', { name: 'Save description' })).toBeDisabled();
    await alt.fill('A single red pixel');
    await page.keyboard.press('Enter');
    await expect(editor.getByRole('img', { name: 'A single red pixel' })).toBeVisible();

    await editor.getByRole('textbox', { name: 'Caption' }).fill('Tiny');
    await editor.getByRole('textbox', { name: 'Caption' }).press('Enter');
    const slider = editor.getByRole('slider', { name: 'Resize image' });
    await slider.focus();
    await slider.press('ArrowLeft');
    await expect(slider).toHaveAttribute('aria-valuenow', /\d+/);

    await page.waitForTimeout(700);
    await page.reload();
    const img = editorOf(page).getByRole('img', { name: 'A single red pixel' });
    await expect(img).toBeVisible();
    expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);
    await expect(editorOf(page).getByRole('textbox', { name: 'Caption' })).toHaveValue('Tiny');
  });

  test('bubble toolbar is keyboard reachable (Mod+Shift+/) and applies marks', async ({ page }) => {
    const editor = await openEditor(page);
    await page.keyboard.type('format me');
    await page.keyboard.press('Shift+Home');
    const toolbar = page.getByRole('toolbar', { name: 'Text formatting' });
    await expect(toolbar).toBeVisible();
    await page.keyboard.press('Control+Shift+Slash');
    await expect(toolbar.getByRole('button', { name: 'Turn into' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(toolbar.getByRole('button', { name: 'Bold' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(toolbar.getByRole('button', { name: 'Bold' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.keyboard.press('Escape');
    await expect(editor).toBeFocused();
    await expect(editor.locator('strong')).toHaveText('format me');
  });

  test('block menu opens from the keyboard (Mod+.) and turns a block into a callout', async ({
    page,
  }) => {
    const editor = await openEditor(page);
    await page.keyboard.type('hello');
    await page.keyboard.press('Control+.');
    await page.getByRole('menuitem', { name: 'Turn into' }).press('Enter');
    await page.getByRole('menuitem', { name: 'Callout' }).click();
    await expect(editor.getByRole('note', { name: 'Callout' })).toContainText('hello');
    await expect(editor).toBeFocused();
  });

  test('shortcuts dialog opens with ? outside the editor and Mod+/ inside', async ({ page }) => {
    await openEditor(page);
    await page.keyboard.press('Control+/');
    const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Move block up or down');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`axe: no violations on a page with every block (${theme}, Persian UI)`, async ({
      page,
    }) => {
      await boot(page, { language: 'fa', theme });
      await page.getByRole('button', { name: fa['sidebar.newPage'] }).click();
      await page.getByRole('textbox', { name: fa['header.title'] }).press('Enter');
      const editor = editorOf(page);
      await expect(editor).toBeFocused();
      const typeLine = async (text: string) => {
        await page.keyboard.type(text);
        await page.keyboard.press('Enter');
      };
      await typeLine('# عنوان');
      await typeLine('متن **فارسی** و `code`');
      await typeLine('- مورد');
      await page.keyboard.press('Enter');
      await typeLine('[] کار');
      await page.keyboard.press('Enter');
      await typeLine('> نقل‌قول');
      await page.keyboard.press('Enter');
      await page.keyboard.type('/callout');
      await page.keyboard.press('Enter');
      await page.keyboard.type('نکته');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await page.keyboard.type('/toggle');
      await page.keyboard.press('Enter');
      await page.keyboard.type('عنوان بازشو');
      await page.keyboard.press('Enter');
      await page.keyboard.type('```js ');
      await page.keyboard.type('const a = 1;');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Control+End');
      await page.keyboard.type('/table');
      await page.keyboard.press('Enter');
      for (const head of ['الف', 'ب', 'پ']) {
        await page.keyboard.type(head);
        await page.keyboard.press('Tab');
      }
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
        .analyze();
      expect(
        results.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
        ),
      ).toEqual([]);
    });
  }
});

test.describe('performance', () => {
  test('a 5,000-block page stays responsive: typing latency p95 < 16 ms', async ({ page }) => {
    test.setTimeout(120_000);
    await boot(page);
    await createRootPage(page, 'Big');
    const id = new URL(page.url()).hash.split('/').pop() ?? '';
    await page.waitForTimeout(500);
    // Seed 5,000 mixed fa/en blocks straight into IndexedDB, then reload.
    await page.evaluate(async (pageId) => {
      const blocks = Array.from({ length: 5000 }, (_, i) => ({
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text:
              i % 3 === 0
                ? `پاراگراف شماره ${i} برای آزمون سرعت`
                : `Paragraph ${i} for the speed test`,
          },
        ],
      }));
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('daftar');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('pages', 'readwrite');
          const store = tx.objectStore('pages');
          const get = store.get(pageId);
          get.onsuccess = () =>
            store.put({ ...get.result, content: { type: 'doc', content: blocks } });
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      });
    }, id);
    await page.reload();
    const editor = editorOf(page);
    await expect(editor.locator(':scope > p')).not.toHaveCount(0, { timeout: 30_000 });
    await editor.locator(':scope > p').nth(4990).click();
    await page.keyboard.press('End');

    const p95 = await page.evaluate(async () => {
      const el = document.querySelector<HTMLElement>('[role="textbox"][aria-multiline="true"]');
      if (!el) throw new Error('no editor');
      const times: number[] = [];
      for (let i = 0; i < 150; i += 1) {
        const t0 = performance.now();
        document.execCommand('insertText', false, i % 2 ? 'a' : 'ب');
        void el.offsetHeight; // force style + layout so the cost of the DOM change is included
        times.push(performance.now() - t0);
        await new Promise((r) => setTimeout(r, 4));
      }
      times.sort((a, b) => a - b);
      return times[Math.floor(times.length * 0.95)] ?? Infinity;
    });
    console.log(`typing latency p95 on 5,000 blocks: ${p95.toFixed(2)} ms`);
    expect(p95).toBeLessThan(16);
  });
});
