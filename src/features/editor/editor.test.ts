import { Editor } from '@tiptap/core';
import { DOMParser as PMDOMParser } from '@tiptap/pm/model';
import type { JSONContent } from '@tiptap/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as TipTapReact from '@tiptap/react';
import { extractMentionTargets } from '@/core/editor/docQuery';
import { blockAtSelection, deleteBlock, duplicateBlock, moveBlock } from './commands/blockOps';
import { runBlock } from './commands/blockActions';
import { buildExtensions } from './extensions';
import { cleanPastedHtml } from './extensions/smartPaste';

// React node views need EditorContent; headless tests fall back to each node's toDOM.
vi.mock('@tiptap/react', async (importOriginal) => ({
  ...(await importOriginal<typeof TipTapReact>()),
  ReactNodeViewRenderer: () => () => null,
}));

const noop = () => {};
const hooks = { openBlockMenu: noop, focusToolbar: noop, openLink: noop, openShortcuts: noop };

const editors: Editor[] = [];
function make(content?: JSONContent | string): Editor {
  const element = document.createElement('div');
  document.body.append(element);
  const editor = new Editor({
    element,
    extensions: buildExtensions({ getPageId: () => 'p1', hooks }),
    content: content ?? '',
  });
  editors.push(editor);
  return editor;
}
afterEach(() => {
  while (editors.length) editors.pop()?.destroy();
  document.body.innerHTML = '';
});

/** Types like a user: input rules run through `handleTextInput`, exactly as in the browser. */
function type(editor: Editor, text: string): void {
  const { view } = editor;
  for (const ch of text) {
    const { from, to } = view.state.selection;
    const handled = view.someProp('handleTextInput', (f) =>
      f(view, from, to, ch, () => view.state.tr.insertText(ch, from, to)),
    );
    if (!handled) view.dispatch(view.state.tr.insertText(ch, from, to));
  }
}

function key(editor: Editor, init: KeyboardEventInit): boolean {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  return Boolean(editor.view.someProp('handleKeyDown', (f) => f(editor.view, event)));
}

const para = (text: string): JSONContent => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});
const doc = (...content: JSONContent[]): JSONContent => ({ type: 'doc', content });
const topTypes = (e: Editor): string[] => (e.getJSON().content ?? []).map((n) => n.type ?? '');
const topTexts = (e: Editor): string[] =>
  (e.getJSON().content ?? []).map((n) => n.content?.[0]?.text ?? '');

describe('markdown input rules', () => {
  const cases: Array<[string, string, Record<string, unknown> | undefined]> = [
    ['# ', 'heading', { level: 1 }],
    ['## ', 'heading', { level: 2 }],
    ['### ', 'heading', { level: 3 }],
    ['- ', 'bulletList', undefined],
    ['* ', 'bulletList', undefined],
    ['1. ', 'orderedList', undefined],
    ['[] ', 'taskList', undefined],
    ['[ ] ', 'taskList', undefined],
    ['> ', 'blockquote', undefined],
    ['``` ', 'codeBlock', undefined],
  ];
  it.each(cases)('typing %j creates a %s', (typed, nodeType, attrs) => {
    const editor = make();
    type(editor, typed);
    const first = editor.getJSON().content?.[0];
    expect(first?.type).toBe(nodeType);
    if (attrs) expect(first?.attrs).toMatchObject(attrs);
  });

  it('typing --- creates a divider and keeps a paragraph after it', () => {
    const editor = make();
    type(editor, '---');
    expect(topTypes(editor)).toEqual(['horizontalRule', 'paragraph']);
  });

  it('applies inline mark shortcuts', () => {
    const editor = make();
    type(editor, '**bold** *it* ~~gone~~ `code`');
    const marks = (editor.getJSON().content?.[0]?.content ?? []).flatMap(
      (n) => n.marks?.map((m) => m.type) ?? [],
    );
    expect(marks).toEqual(['bold', 'italic', 'strike', 'code']);
  });

  it('works on Persian text', () => {
    const editor = make();
    type(editor, '## ');
    type(editor, 'عنوان');
    expect(editor.getJSON().content?.[0]).toMatchObject({ type: 'heading', attrs: { level: 2 } });
    expect(editor.getText()).toBe('عنوان');
  });
});

describe('block commands (turn into / insert)', () => {
  it('turns a paragraph into each text block and back', () => {
    const editor = make(doc(para('hello')));
    runBlock(editor, 'heading2');
    expect(topTypes(editor)).toEqual(['heading']);
    runBlock(editor, 'callout');
    expect(topTypes(editor)).toEqual(['callout']);
    runBlock(editor, 'paragraph');
    expect(topTypes(editor)).toEqual(['paragraph']);
    runBlock(editor, 'toggle');
    expect(topTypes(editor)).toEqual(['toggle']);
  });

  it('converting a list item to a heading lifts it out of the list instead of nesting', () => {
    const editor = make(
      doc({
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [para('a')] },
          { type: 'listItem', content: [para('b')] },
        ],
      }),
    );
    editor.commands.setTextSelection(3);
    runBlock(editor, 'heading1');
    expect(topTypes(editor)[0]).toBe('heading');
    expect(topTypes(editor)).toContain('bulletList');
  });

  it('inserting a divider into an empty paragraph replaces it', () => {
    const editor = make(doc(para('keep'), { type: 'paragraph' }));
    editor.commands.focus('end');
    runBlock(editor, 'divider');
    expect(topTypes(editor)).toEqual(['paragraph', 'horizontalRule', 'paragraph']);
  });

  it('inserts a 3x3 table with a header row, and a bookmark block', () => {
    const editor = make(doc({ type: 'paragraph' }));
    runBlock(editor, 'table');
    const table = editor.getJSON().content?.[0];
    expect(table?.type).toBe('table');
    expect(table?.content).toHaveLength(3);
    expect(table?.content?.[0]?.content?.[0]?.type).toBe('tableHeader');
  });

  it('inserts a bookmark block with an empty url awaiting input', () => {
    const editor = make(doc({ type: 'paragraph' }));
    runBlock(editor, 'bookmark');
    expect(topTypes(editor)).toEqual(['bookmark', 'paragraph']);
    expect(editor.getJSON().content?.[0]?.attrs).toMatchObject({ url: '' });
  });

  it('table commands add/remove rows and columns and toggle the header row', () => {
    const editor = make(doc({ type: 'paragraph' }));
    runBlock(editor, 'table');
    editor.commands.addRowAfter();
    editor.commands.addColumnAfter();
    let table = editor.getJSON().content?.[0];
    expect(table?.content).toHaveLength(4);
    expect(table?.content?.[0]?.content).toHaveLength(4);
    editor.commands.deleteRow();
    editor.commands.deleteColumn();
    table = editor.getJSON().content?.[0];
    expect(table?.content).toHaveLength(3);
    expect(table?.content?.[0]?.content).toHaveLength(3);
    // deleteRow removed the header row (the caret was in it); the header can be switched on and off
    editor.commands.focus('start');
    expect(editor.commands.toggleHeaderRow()).toBe(true);
    expect(editor.getJSON().content?.[0]?.content?.[0]?.content?.[0]?.type).toBe('tableHeader');
    expect(editor.commands.toggleHeaderRow()).toBe(true);
    expect(editor.getJSON().content?.[0]?.content?.[0]?.content?.[0]?.type).toBe('tableCell');
  });

  it('callout variants change icon with the variant', () => {
    const editor = make(doc(para('x')));
    runBlock(editor, 'callout');
    editor.commands.setCalloutVariant('red');
    expect(editor.getJSON().content?.[0]?.attrs).toMatchObject({ variant: 'red', icon: '🚨' });
  });

  it('toggle: flipToggle collapses/expands and Mod+Enter does the same', () => {
    const editor = make(
      doc({ type: 'toggle', attrs: { open: true }, content: [para('title'), para('body')] }),
    );
    editor.commands.setTextSelection(3);
    expect(editor.commands.flipToggle()).toBe(true);
    expect(editor.getJSON().content?.[0]?.attrs?.['open']).toBe(false);
    expect(key(editor, { code: 'Enter', key: 'Enter', ctrlKey: true })).toBe(true);
    expect(editor.getJSON().content?.[0]?.attrs?.['open']).toBe(true);
  });
});

describe('moving, duplicating and deleting blocks', () => {
  const three = () => make(doc(para('one'), para('two'), para('three')));

  it('Alt+ArrowUp / Alt+ArrowDown reorder the block at the caret and follow it', () => {
    const editor = three();
    editor.commands.setTextSelection(7); // inside "two"
    expect(key(editor, { code: 'ArrowUp', key: 'ArrowUp', altKey: true })).toBe(true);
    expect(topTexts(editor)).toEqual(['two', 'one', 'three']);
    expect(key(editor, { code: 'ArrowDown', key: 'ArrowDown', altKey: true })).toBe(true);
    expect(key(editor, { code: 'ArrowDown', key: 'ArrowDown', altKey: true })).toBe(true);
    expect(topTexts(editor)).toEqual(['one', 'three', 'two']);
    // the caret moved with the block
    expect(editor.state.selection.$from.parent.textContent).toBe('two');
    expect(key(editor, { code: 'ArrowDown', key: 'ArrowDown', altKey: true })).toBe(true); // edge: handled, no-op
    expect(topTexts(editor)).toEqual(['one', 'three', 'two']);
  });

  it('a whole reorder is one undo step', () => {
    const editor = three();
    editor.commands.setTextSelection(7);
    key(editor, { code: 'ArrowUp', key: 'ArrowUp', altKey: true });
    editor.commands.undo();
    expect(topTexts(editor)).toEqual(['one', 'two', 'three']);
    editor.commands.redo();
    expect(topTexts(editor)).toEqual(['two', 'one', 'three']);
  });

  it('Mod+D duplicates the block after itself', () => {
    const editor = three();
    editor.commands.setTextSelection(2);
    expect(key(editor, { code: 'KeyD', key: 'd', ctrlKey: true })).toBe(true);
    expect(topTexts(editor)).toEqual(['one', 'one', 'two', 'three']);
  });

  it('shortcuts match on the physical key, so they work with a Persian layout', () => {
    const editor = three();
    editor.commands.setTextSelection(2);
    expect(key(editor, { code: 'KeyD', key: 'ی', ctrlKey: true })).toBe(true);
    expect(topTexts(editor)).toHaveLength(4);
  });

  it('moves list items inside their list (deep) and a top-level list as a unit via the handle (shallow)', () => {
    const editor = make(
      doc({
        type: 'bulletList',
        content: ['a', 'b', 'c'].map((t) => ({ type: 'listItem', content: [para(t)] })),
      }),
    );
    editor.commands.setTextSelection(8); // inside "b"
    const ref = blockAtSelection(editor.state, true);
    expect(ref?.node.type.name).toBe('listItem');
    if (ref) moveBlock(editor, ref, -1);
    const items = editor
      .getJSON()
      .content?.[0]?.content?.map((i) => i.content?.[0]?.content?.[0]?.text);
    expect(items).toEqual(['b', 'a', 'c']);
  });

  it('children of a toggle never swap with its summary', () => {
    const editor = make(doc({ type: 'toggle', content: [para('title'), para('x'), para('y')] }));
    editor.commands.setTextSelection(10); // inside "x"
    const ref = blockAtSelection(editor.state, false);
    expect(ref?.node.textContent).toBe('x');
    expect(ref && moveBlock(editor, ref, -1)).toBe(false);
    expect(ref && moveBlock(editor, ref, 1)).toBe(true);
  });

  it('deleting the only block leaves an empty paragraph, never an invalid document', () => {
    const editor = make(doc(para('solo')));
    const ref = blockAtSelection(editor.state, true);
    if (ref) deleteBlock(editor, ref);
    expect(editor.getJSON().content).toEqual([{ type: 'paragraph', attrs: expect.any(Object) }]);
  });

  it('duplicating and deleting list items keeps list structure valid', () => {
    const editor = make(
      doc({ type: 'orderedList', content: [{ type: 'listItem', content: [para('only')] }] }),
    );
    editor.commands.setTextSelection(3);
    const ref = blockAtSelection(editor.state, true);
    if (ref) duplicateBlock(editor, ref);
    expect(editor.getJSON().content?.[0]?.content).toHaveLength(2);
    const after = blockAtSelection(editor.state, true);
    if (after) deleteBlock(editor, after);
    expect(editor.getJSON().content?.[0]?.content).toHaveLength(1);
  });
});

describe('50-operation undo/redo', () => {
  it('undoes and redoes fifty block operations back to the exact starting document', () => {
    const editor = make(doc(para('a'), para('b'), para('c')));
    const start = JSON.stringify(editor.getJSON());
    for (let i = 0; i < 50; i += 1) {
      editor.commands.setTextSelection(1 + (i % 3) * 2);
      if (i % 5 === 0) key(editor, { code: 'KeyD', key: 'd', ctrlKey: true });
      else if (i % 2 === 0) key(editor, { code: 'ArrowDown', key: 'ArrowDown', altKey: true });
      else key(editor, { code: 'ArrowUp', key: 'ArrowUp', altKey: true });
      editor.commands.insertContent('x');
    }
    const end = JSON.stringify(editor.getJSON());
    expect(end).not.toBe(start);
    for (let i = 0; i < 200; i += 1) editor.commands.undo();
    expect(JSON.stringify(editor.getJSON())).toBe(start);
    for (let i = 0; i < 200; i += 1) editor.commands.redo();
    expect(JSON.stringify(editor.getJSON())).toBe(end);
  });
});

describe('direction (RTL/LTR per block)', () => {
  const dirOf = (editor: Editor, selector: string): string | null =>
    editor.view.dom.querySelector(selector)?.getAttribute('dir') ?? null;

  it('text blocks use dir=auto, containers resolve from their first strong character', () => {
    const editor = make(
      doc(
        { type: 'bulletList', content: [{ type: 'listItem', content: [para('سلام')] }] },
        { type: 'orderedList', content: [{ type: 'listItem', content: [para('hello')] }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'سلام' }] },
      ),
    );
    expect(dirOf(editor, 'ul')).toBe('rtl');
    expect(dirOf(editor, 'ul > li')).toBe('rtl');
    expect(dirOf(editor, 'ol')).toBe('ltr');
    expect(dirOf(editor, 'ol > li')).toBe('ltr');
    expect(editor.view.dom.querySelector('ul > li > p')?.getAttribute('dir')).toBe('auto');
  });

  it('an item mirrors independently inside a list of another language', () => {
    const editor = make(
      doc({
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [para('فارسی')] },
          { type: 'listItem', content: [para('English')] },
        ],
      }),
    );
    const dirs = [...editor.view.dom.querySelectorAll('li')].map((li) => li.getAttribute('dir'));
    expect(dirs).toEqual(['rtl', 'ltr']);
  });

  it('a user override beats auto-detection, and "auto" (null) restores it', () => {
    const editor = make(
      doc(
        { type: 'blockquote', attrs: { dir: 'ltr' }, content: [para('سلام')] },
        { type: 'paragraph', attrs: { dir: 'rtl' }, content: [{ type: 'text', text: 'abc' }] },
      ),
    );
    expect(dirOf(editor, 'blockquote')).toBe('ltr');
    expect(editor.view.dom.lastElementChild?.getAttribute('dir')).toBe('rtl');
    editor.commands.command(({ tr }) => {
      tr.setNodeMarkup(0, undefined, { dir: null });
      return true;
    });
    expect(dirOf(editor, 'blockquote')).toBe('rtl');
  });

  it('typing into a block keeps its dir="auto" (a decoration must never delete it)', () => {
    const editor = make(doc({ type: 'paragraph' }));
    expect(dirOf(editor, 'p')).toBe('auto');
    editor.commands.insertContent('سلام');
    expect(dirOf(editor, 'p')).toBe('auto');
    expect(editor.view.dom.querySelector('p')?.classList.contains('dc-empty-rtl')).toBe(false);
  });

  it('re-resolves a container when its first line changes language', () => {
    const editor = make(
      doc({ type: 'bulletList', content: [{ type: 'listItem', content: [para('abc')] }] }),
    );
    expect(dirOf(editor, 'ul')).toBe('ltr');
    editor.commands.setTextSelection(2);
    editor.commands.command(({ tr, state }) => {
      tr.replaceWith(3, state.doc.content.size - 2, state.schema.text('سلام'));
      return true;
    });
    expect(dirOf(editor, 'ul')).toBe('rtl');
  });
});

describe('ZWNJ (نیم‌فاصله)', () => {
  const ZWNJ = '\u200c';

  it('Shift+Space after an Arabic-script letter inserts ZWNJ', () => {
    const editor = make(doc(para('می')));
    editor.commands.focus('end');
    expect(key(editor, { code: 'Space', key: ' ', shiftKey: true })).toBe(true);
    expect(editor.getText()).toBe(`می${ZWNJ}`);
  });

  it('Shift+Space in Latin text stays a normal space', () => {
    const editor = make(doc(para('abc')));
    editor.commands.focus('end');
    expect(key(editor, { code: 'Space', key: ' ', shiftKey: true })).toBe(false);
  });

  it('ZWNJ survives JSON save/load, HTML parse and paste', () => {
    const text = `می${ZWNJ}خواهم`;
    const editor = make(doc(para(text)));
    const saved = JSON.stringify(editor.getJSON());
    expect(saved).toContain(ZWNJ);
    const reloaded = make(JSON.parse(saved) as JSONContent);
    expect(reloaded.getText()).toBe(text);
    const fromHtml = make(`<p>${text}</p>`);
    expect(fromHtml.getText()).toBe(text);
    // the paste path: clean the HTML, parse it with the schema, replace the selection
    const target = make(doc({ type: 'paragraph' }));
    const dom = new window.DOMParser().parseFromString(
      cleanPastedHtml(`<p>${text}</p>`),
      'text/html',
    ).body;
    const slice = PMDOMParser.fromSchema(target.schema).parseSlice(dom);
    target.view.dispatch(target.state.tr.replaceSelection(slice));
    expect(target.getText()).toBe(text);
  });
});

describe('colour marks', () => {
  it('stores tone names, defaults an unknown mark colour safely, and toggles', () => {
    const editor = make(doc(para('word')));
    editor.commands.selectAll();
    editor.commands.setHighlight('red');
    expect(editor.getJSON().content?.[0]?.content?.[0]?.marks).toEqual([
      { type: 'highlight', attrs: { tone: 'red' } },
    ]);
    editor.commands.toggleHighlight('red');
    expect(editor.getJSON().content?.[0]?.content?.[0]?.marks).toBeUndefined();
    editor.commands.setTextTone('blue');
    expect(editor.isActive('textTone', { tone: 'blue' })).toBe(true);
    const parsed = make('<p><mark data-tone="neon">x</mark><mark>y</mark></p>');
    const tones = (parsed.getJSON().content?.[0]?.content ?? []).map(
      (n) => n.marks?.[0]?.attrs?.['tone'],
    );
    // both marks resolve to the safe default and merge into one run
    expect(tones).toEqual(['yellow']);
  });
});

describe('page mentions', () => {
  it('serialise by id, expose their targets for the backlinks index and survive HTML round-trip', () => {
    const editor = make(
      doc({
        type: 'paragraph',
        content: [
          { type: 'text', text: 'see ' },
          { type: 'pageMention', attrs: { pageId: 'target-1', label: 'Target' } },
        ],
      }),
    );
    expect(extractMentionTargets(editor.getJSON())).toEqual(['target-1']);
    expect(editor.getText()).toContain('Target');
    const again = make(editor.getHTML());
    expect(extractMentionTargets(again.getJSON())).toEqual(['target-1']);
  });
});

describe('smart paste', () => {
  function paste(
    editor: Editor,
    data: { text?: string; html?: string; types?: string[] },
  ): boolean {
    const clipboardData = {
      files: [],
      types: data.types ?? [],
      getData: (type: string) =>
        type === 'text/plain' ? (data.text ?? '') : type === 'text/html' ? (data.html ?? '') : '',
    };
    const event = { clipboardData, preventDefault: () => {} } as unknown as ClipboardEvent;
    return Boolean(
      editor.view.someProp('handlePaste', (f) =>
        f(editor.view, event, editor.state.doc.slice(0, 0)),
      ),
    );
  }

  it('a URL pasted over selected text links that text', () => {
    const editor = make(doc(para('click here')));
    editor.commands.selectAll();
    expect(paste(editor, { text: 'https://daftar.app/docs' })).toBe(true);
    const node = editor.getJSON().content?.[0]?.content?.[0];
    expect(node?.text).toBe('click here');
    expect(node?.marks?.[0]).toMatchObject({
      type: 'link',
      attrs: { href: 'https://daftar.app/docs' },
    });
  });

  it('a URL with no selection becomes linked text', () => {
    const editor = make(doc({ type: 'paragraph' }));
    expect(paste(editor, { text: 'https://daftar.app' })).toBe(true);
    expect(editor.getJSON().content?.[0]?.content?.[0]?.marks?.[0]?.type).toBe('link');
  });

  it('plain-text markdown becomes real blocks', () => {
    const editor = make(doc({ type: 'paragraph' }));
    expect(paste(editor, { text: '# عنوان\n\n- یک\n- دو\n\n**bold** text' })).toBe(true);
    expect(topTypes(editor)).toContain('heading');
    expect(topTypes(editor)).toContain('bulletList');
    expect(editor.getText()).toContain('عنوان');
  });

  it('structured HTML is left to ProseMirror, and prose without markdown is untouched', () => {
    const editor = make(doc({ type: 'paragraph' }));
    expect(paste(editor, { text: '# Title', html: '<h1>Title</h1>' })).toBe(false);
    expect(paste(editor, { text: 'just a sentence' })).toBe(false);
  });

  it('pastes are literal inside a code block', () => {
    const editor = make(doc({ type: 'codeBlock', content: [{ type: 'text', text: 'x' }] }));
    editor.commands.focus('end');
    expect(paste(editor, { text: '# not a heading' })).toBe(false);
  });

  it('cleans Google Docs wrappers so a paste does not turn bold', () => {
    const html =
      '<meta charset="utf-8"><b style="font-weight:normal" id="docs-internal-guid-1"><p>hi</p></b>';
    expect(cleanPastedHtml(html)).toBe('<p>hi</p>');
  });
});

describe('document invariants', () => {
  it('always keeps an empty paragraph after a trailing non-text block', () => {
    const editor = make(doc(para('x'), { type: 'horizontalRule' }));
    editor.commands.insertContentAt(editor.state.doc.content.size, { type: 'horizontalRule' });
    expect(topTypes(editor).at(-1)).toBe('paragraph');
  });

  it('round-trips every block type through JSON unchanged', () => {
    const content = doc(
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'T' }] },
      {
        type: 'taskList',
        content: [{ type: 'taskItem', attrs: { checked: true }, content: [para('t')] }],
      },
      { type: 'callout', attrs: { variant: 'blue', icon: '💡' }, content: [para('c')] },
      { type: 'toggle', attrs: { open: false }, content: [para('a'), para('b')] },
      { type: 'codeBlock', attrs: { language: 'ts' }, content: [{ type: 'text', text: 'let a' }] },
      { type: 'image', attrs: { assetId: 'a1', alt: '', caption: 'cap', width: 320 } },
      { type: 'bookmark', attrs: { url: 'https://x.io', title: 'x.io' } },
    );
    const first = make(content).getJSON();
    const second = make(first).getJSON();
    expect(second).toEqual(first);
    const kinds = (first.content ?? []).map((n) => n.type);
    expect(kinds.slice(0, 7)).toEqual([
      'heading',
      'taskList',
      'callout',
      'toggle',
      'codeBlock',
      'image',
      'bookmark',
    ]);
    expect(first.content?.[5]?.attrs).toMatchObject({
      assetId: 'a1',
      alt: '',
      caption: 'cap',
      width: 320,
    });
  });
});

describe('performance: a 5,000-block page', () => {
  it('keeps per-keystroke work (transaction + decorations + view update) under the 16 ms frame budget at p95', () => {
    const blocks: JSONContent[] = [];
    for (let i = 0; i < 5000; i += 1) {
      blocks.push(
        i % 3 === 0
          ? para(`پاراگراف شماره ${i} برای آزمون سرعت`)
          : para(`Paragraph number ${i} for the speed test`),
      );
    }
    const editor = make(doc(...blocks));
    editor.commands.setTextSelection(editor.state.doc.content.size - 8);
    const times: number[] = [];
    for (let i = 0; i < 200; i += 1) {
      const t0 = performance.now();
      editor.view.dispatch(editor.state.tr.insertText('a'));
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const p95 = times[Math.floor(times.length * 0.95)] ?? Infinity;
    expect(editor.state.doc.childCount).toBeGreaterThanOrEqual(5000);
    expect(p95).toBeLessThan(16);
  }, 60_000);
});
