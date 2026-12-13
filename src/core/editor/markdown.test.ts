import { describe, expect, it } from 'vitest';
import { isSingleUrl, looksLikeMarkdown, markdownToBlocks } from './markdown';

const types = (blocks: Array<{ type: string }>): string[] => blocks.map((b) => b.type);

describe('markdownToBlocks', () => {
  it('parses headings (clamped to level 3) and paragraphs', () => {
    const blocks = markdownToBlocks('# One\n\n#### Four\n\nplain text');
    expect(types(blocks)).toEqual(['heading', 'heading', 'paragraph']);
    expect(blocks[0]?.attrs).toEqual({ level: 1 });
    expect(blocks[1]?.attrs).toEqual({ level: 3 });
  });

  it('keeps single newlines as hard breaks', () => {
    const [p] = markdownToBlocks('a\nb');
    expect(p?.content?.map((n) => n.type)).toEqual(['text', 'hardBreak', 'text']);
  });

  it('parses nested bullet, ordered and task lists', () => {
    const blocks = markdownToBlocks('- a\n  - b\n- c\n\n1. x\n2. y\n\n- [ ] todo\n- [x] done');
    expect(types(blocks)).toEqual(['bulletList', 'orderedList', 'taskList']);
    const nested = blocks[0]?.content?.[0]?.content;
    expect(types(nested ?? [])).toEqual(['paragraph', 'bulletList']);
    const tasks = blocks[2]?.content ?? [];
    expect(tasks.map((t) => t.attrs?.['checked'])).toEqual([false, true]);
  });

  it('keeps the start number of an ordered list', () => {
    const [list] = markdownToBlocks('3. c\n4. d');
    expect(list?.attrs).toEqual({ start: 3 });
  });

  it('parses quotes, fenced code, rules and tables', () => {
    const blocks = markdownToBlocks(
      '> quoted\n\n```ts\nconst a = 1;\n```\n\n---\n\n| a | b |\n|---|---|\n| 1 | 2 |',
    );
    expect(types(blocks)).toEqual(['blockquote', 'codeBlock', 'horizontalRule', 'table']);
    expect(blocks[1]?.attrs).toEqual({ language: 'ts' });
    expect(blocks[1]?.content?.[0]?.text).toBe('const a = 1;');
    const rows = blocks[3]?.content ?? [];
    expect(rows[0]?.content?.[0]?.type).toBe('tableHeader');
    expect(rows[1]?.content?.[1]?.type).toBe('tableCell');
  });

  it('parses inline marks, links and bare URLs', () => {
    const [p] = markdownToBlocks('**b** *i* ~~s~~ `c` ==h== [t](https://x.io) https://y.io/a.');
    const marks = (p?.content ?? []).flatMap((n) => n.marks?.map((m) => m.type) ?? []);
    expect(marks).toEqual(['bold', 'italic', 'strike', 'code', 'highlight', 'link', 'link']);
    const bare = p?.content?.find((n) => n.marks?.[0]?.attrs?.['href'] === 'https://y.io/a');
    expect(bare?.text).toBe('https://y.io/a');
  });

  it('works with Persian text and keeps ZWNJ intact', () => {
    const [h, p] = markdownToBlocks('## می‌خواهم\n\nاین یک **آزمون** است');
    expect(h?.content?.[0]?.text).toBe('می\u200cخواهم');
    expect(p?.content?.map((n) => n.text)).toEqual(['این یک ', 'آزمون', ' است']);
  });

  it('turns a lone image line into an image block and never loops on odd input', () => {
    expect(types(markdownToBlocks('![alt](https://x.io/a.png)'))).toEqual(['image']);
    expect(() => markdownToBlocks('| |\n\n```\n\n> \n- \n1.')).not.toThrow();
  });
});

describe('looksLikeMarkdown / isSingleUrl', () => {
  it('detects structure but leaves ordinary prose alone', () => {
    expect(looksLikeMarkdown('# Title')).toBe(true);
    expect(looksLikeMarkdown('some **bold** text')).toBe(true);
    expect(looksLikeMarkdown('- a\n- b')).toBe(true);
    expect(looksLikeMarkdown('just a sentence, nothing special.')).toBe(false);
    expect(looksLikeMarkdown('یک جمله‌ی ساده')).toBe(false);
  });

  it('recognises a single URL only', () => {
    expect(isSingleUrl(' https://daftar.app/x?y=1 ')).toBe(true);
    expect(isSingleUrl('see https://daftar.app')).toBe(false);
    expect(isSingleUrl('ftp://x')).toBe(false);
  });
});
