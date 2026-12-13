import { nanoid } from 'nanoid';
import { isDocNode, type DocNode } from '../editor/docTypes';
import { parseDateInput } from '../dates/mention';

/**
 * Quick Capture: turn a line of text into a block and append it to the Inbox page's document. Pure, so the
 * capture UI (which phase 7 may render in its own window) only needs `appendCapture` plus somewhere to
 * store the result.
 */
export type CaptureKind = 'note' | 'todo';

/** `@today`, `@tomorrow`, `@+3d`, `@2025-03-01` anywhere in the text become date mentions. */
const TOKEN = /(^|\s)@(\S+)/g;

export function parseInline(text: string, now: Date = new Date()): DocNode[] {
  const nodes: DocNode[] = [];
  let last = 0;
  const push = (value: string): void => {
    if (value !== '') nodes.push({ type: 'text', text: value });
  };
  for (const match of text.matchAll(TOKEN)) {
    const word = match[2] ?? '';
    const date = parseDateInput(word, now);
    if (!date) continue;
    const start = match.index + (match[1]?.length ?? 0);
    push(text.slice(last, start));
    nodes.push({ type: 'dateMention', attrs: { id: nanoid(8), date, time: '', remind: null } });
    last = start + 1 + word.length;
  }
  push(text.slice(last));
  return nodes;
}

function blockFor(text: string, kind: CaptureKind, now: Date): DocNode {
  const inline = parseInline(text, now);
  const paragraph: DocNode = inline.length > 0 ? { type: 'paragraph', content: inline } : { type: 'paragraph' };
  return kind === 'todo'
    ? { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [paragraph] }] }
    : paragraph;
}

/** Appends the captured line, replacing a lone empty paragraph (a fresh Inbox) instead of leaving a gap. */
export function appendCapture(doc: unknown, text: string, kind: CaptureKind, now: Date = new Date()): DocNode {
  const block = blockFor(text.trim(), kind, now);
  const content = isDocNode(doc) && doc.type === 'doc' ? [...(doc.content ?? [])] : [];
  const last = content[content.length - 1];
  if (last && last.type === 'paragraph' && (last.content?.length ?? 0) === 0) content.pop();
  content.push(block);
  // Keep a trailing empty paragraph so the user can keep typing below the capture.
  content.push({ type: 'paragraph' });
  return { type: 'doc', content };
}
