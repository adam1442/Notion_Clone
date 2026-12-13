import { newId } from '@/core/model/ids';
import { buildTreeIndex } from '@/core/lib/tree';
import { planCreate } from '@/core/lib/pageOps';
import type { ID, Language, Page } from '@/core/model/types';
import { translate, type MessageKey } from '@/i18n';

// Minimal TipTap/ProseMirror JSON builders, so the seed content is already valid for phase 2.
interface TextNode {
  type: 'text';
  text: string;
}
const text = (value: string): TextNode => ({ type: 'text', text: value });
const paragraph = (value: string) => ({ type: 'paragraph', content: [text(value)] });
const heading = (level: number, value: string) => ({
  type: 'heading',
  attrs: { level },
  content: [text(value)],
});
const bullets = (items: string[]) => ({
  type: 'bulletList',
  content: items.map((item) => ({ type: 'listItem', content: [paragraph(item)] })),
});
const doc = (...content: unknown[]) => ({ type: 'doc', content });

/** First-run content in the active language: a Welcome page with two sub-pages. */
export function buildWelcomePages(
  language: Language,
  now: number,
): { pages: Page[]; welcomeId: ID } {
  const t = (key: MessageKey): string => translate(language, key);
  const pages: Page[] = [];
  const add = (init: Parameters<typeof planCreate>[1]): Page => {
    const page = planCreate(buildTreeIndex(pages), init);
    pages.push(page);
    return page;
  };

  const welcome = add({
    id: newId(),
    parentId: null,
    now,
    title: t('welcome.title'),
    icon: '👋',
    content: doc(
      heading(2, t('welcome.h1')),
      paragraph(t('welcome.p1')),
      heading(3, t('welcome.h2')),
      bullets([t('welcome.b1'), t('welcome.b2'), t('welcome.b3')]),
    ),
  });
  add({
    id: newId(),
    parentId: welcome.id,
    now,
    title: t('welcome.child1'),
    icon: '🚀',
    content: doc(paragraph(t('welcome.child1.p1'))),
  });
  add({
    id: newId(),
    parentId: welcome.id,
    now,
    title: t('welcome.child2'),
    icon: '⌨️',
    content: doc(paragraph(t('welcome.child2.p1'))),
  });
  return { pages, welcomeId: welcome.id };
}
