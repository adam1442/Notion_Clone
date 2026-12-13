import { describe, expect, it } from 'vitest';
import {
  collectAssetIds,
  extractMentionTargets,
  findFirstImage,
  syncMentionLabels,
} from './docQuery';
import type { DocNode } from './docTypes';

const mention = (pageId: string, label: string): DocNode => ({
  type: 'pageMention',
  attrs: { pageId, label },
});

const doc: DocNode = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'see ' }, mention('a', 'Old A')] },
    {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [{ type: 'paragraph', content: [mention('b', 'B'), mention('a', 'Old A')] }],
        },
      ],
    },
    { type: 'image', attrs: { assetId: 'img1' } },
    { type: 'image', attrs: { src: 'https://x.io/a.png' } },
  ],
};

describe('docQuery', () => {
  it('extracts unique mention targets in document order, at any depth', () => {
    expect(extractMentionTargets(doc)).toEqual(['a', 'b']);
    expect(extractMentionTargets(null)).toEqual([]);
    expect(extractMentionTargets({ type: 'doc' })).toEqual([]);
  });

  it('collects asset ids of stored images only', () => {
    expect(collectAssetIds(doc)).toEqual(['img1']);
  });

  it('syncMentionLabels refreshes renamed targets and shares untouched subtrees', () => {
    const titles: Record<string, string> = { a: 'New A', b: 'B' };
    const { doc: next, changed } = syncMentionLabels(doc, (id) => titles[id] ?? null);
    expect(changed).toBe(true);
    const labels = JSON.stringify(next);
    expect(labels).toContain('New A');
    expect(labels).not.toContain('Old A');
    // the image blocks were not touched: same object identity
    expect(next.content?.[2]).toBe(doc.content?.[2]);
  });

  it('reports no change (and keeps identity) when labels are current or the page is unknown', () => {
    const same = syncMentionLabels(doc, () => null);
    expect(same.changed).toBe(false);
    expect(same.doc).toBe(doc);
    const current = syncMentionLabels(doc, (id) => (id === 'a' ? 'Old A' : 'B'));
    expect(current.changed).toBe(false);
    expect(current.doc).toBe(doc);
  });
});

describe('findFirstImage', () => {
  it('returns the first image in document order, nested or not', () => {
    const tree: DocNode = {
      type: 'doc',
      content: [
        { type: 'paragraph' },
        { type: 'callout', content: [{ type: 'image', attrs: { assetId: 'a1' } }] },
        { type: 'image', attrs: { assetId: 'a2' } },
      ],
    };
    expect(findFirstImage(tree)).toEqual({ assetId: 'a1', src: null });
  });

  it('accepts safe remote sources only and skips empty images', () => {
    const tree: DocNode = {
      type: 'doc',
      content: [
        { type: 'image', attrs: { src: 'javascript:alert(1)' } },
        { type: 'image', attrs: { src: 'https://example.com/x.png' } },
      ],
    };
    expect(findFirstImage(tree)).toEqual({ assetId: null, src: 'https://example.com/x.png' });
    expect(findFirstImage(null)).toBeNull();
    expect(findFirstImage({ type: 'doc', content: [{ type: 'paragraph' }] })).toBeNull();
  });
});
