import type { Editor } from '@tiptap/core';
import type { Node as PMNode, ResolvedPos } from '@tiptap/pm/model';
import { NodeSelection, TextSelection, type EditorState } from '@tiptap/pm/state';

/**
 * Structural block operations on a ProseMirror document. Every operation is a single
 * transaction, so it is one undo step and keeps the editor's selection/IME state consistent.
 *
 * What counts as "a block" depends on who asks:
 *  - the *handle* (shallow): a list/task item, otherwise the top-level block;
 *  - the *keyboard* (deep): additionally any child of a callout, quote or toggle.
 */
export interface BlockRef {
  /** Position directly before the block. */
  pos: number;
  node: PMNode;
  /** Depth of the node (1 = child of the document). */
  depth: number;
}

const ITEMS = new Set(['listItem', 'taskItem']);
const CONTAINERS = new Set(['callout', 'blockquote', 'toggle']);

export function findBlock($pos: ResolvedPos, shallow: boolean): BlockRef | null {
  for (let depth = $pos.depth; depth >= 1; depth -= 1) {
    const node = $pos.node(depth);
    const parent = $pos.node(depth - 1);
    const movable =
      ITEMS.has(node.type.name) || depth === 1 || (!shallow && CONTAINERS.has(parent.type.name));
    if (movable) return { pos: $pos.before(depth), node, depth };
  }
  const after = $pos.nodeAfter;
  return $pos.depth === 0 && after ? { pos: $pos.pos, node: after, depth: 1 } : null;
}

export function blockAtSelection(state: EditorState, shallow: boolean): BlockRef | null {
  const { selection } = state;
  if (selection instanceof NodeSelection && !selection.node.isInline) {
    return { pos: selection.from, node: selection.node, depth: selection.$from.depth + 1 };
  }
  return findBlock(selection.$from, shallow);
}

/** Re-reads the block at `pos` from the *current* state (positions go stale after edits). */
export function blockAt(state: EditorState, pos: number): BlockRef | null {
  const node = state.doc.nodeAt(pos);
  if (!node) return null;
  return { pos, node, depth: state.doc.resolve(pos).depth + 1 };
}

function selectionAfterMove(state: EditorState, ref: BlockRef, newPos: number, doc: PMNode) {
  const { selection } = state;
  const inside = selection.from >= ref.pos && selection.to <= ref.pos + ref.node.nodeSize;
  if (selection instanceof NodeSelection && selection.from === ref.pos) {
    return NodeSelection.create(doc, newPos);
  }
  if (inside) {
    const offset = newPos - ref.pos;
    return TextSelection.create(doc, selection.anchor + offset, selection.head + offset);
  }
  return TextSelection.near(doc.resolve(newPos + 1));
}

export function moveBlock(editor: Editor, ref: BlockRef, direction: -1 | 1): boolean {
  const { state, view } = editor;
  const $pos = state.doc.resolve(ref.pos);
  const parent = $pos.parent;
  const index = $pos.index();
  const targetIndex = index + direction;
  if (targetIndex < 0 || targetIndex >= parent.childCount) return false;
  // A toggle's first child is its summary: it neither moves nor can be swapped with.
  if (parent.type.name === 'toggle' && (index === 0 || targetIndex === 0)) return false;

  const sibling = parent.child(targetIndex);
  const size = ref.node.nodeSize;
  const tr = state.tr;
  let newPos: number;
  if (direction === -1) {
    newPos = ref.pos - sibling.nodeSize;
    tr.insert(newPos, ref.node).delete(ref.pos + size, ref.pos + size * 2);
  } else {
    newPos = ref.pos + sibling.nodeSize;
    tr.insert(ref.pos + size + sibling.nodeSize, ref.node).delete(ref.pos, ref.pos + size);
  }
  tr.setSelection(selectionAfterMove(state, ref, newPos, tr.doc));
  view.dispatch(tr.scrollIntoView());
  return true;
}

export function duplicateBlock(editor: Editor, ref: BlockRef): boolean {
  const { state, view } = editor;
  const at = ref.pos + ref.node.nodeSize;
  const tr = state.tr.insert(at, ref.node);
  tr.setSelection(
    ref.node.isAtom && !ref.node.isInline
      ? NodeSelection.create(tr.doc, at)
      : TextSelection.near(tr.doc.resolve(at + 1)),
  );
  view.dispatch(tr.scrollIntoView());
  return true;
}

/** Walks up to the first ancestor that has siblings, so deleting never leaves an invalid node. */
function deletable(state: EditorState, ref: BlockRef): BlockRef {
  let current = ref;
  while (current.depth > 1) {
    const $pos = state.doc.resolve(current.pos);
    if ($pos.parent.childCount > 1) break;
    const depth = current.depth - 1;
    current = { pos: $pos.before(depth), node: $pos.node(depth), depth };
  }
  return current;
}

export function deleteBlock(editor: Editor, ref: BlockRef): boolean {
  const { state, view } = editor;
  const target = deletable(state, ref);
  const paragraph = state.schema.nodes['paragraph'];
  const tr = state.tr;
  const end = target.pos + target.node.nodeSize;
  if (target.depth === 1 && state.doc.childCount === 1 && paragraph) {
    tr.replaceWith(target.pos, end, paragraph.create());
  } else {
    tr.delete(target.pos, end);
  }
  const $near = tr.doc.resolve(Math.min(target.pos, tr.doc.content.size));
  tr.setSelection(TextSelection.near($near, -1));
  view.dispatch(tr.scrollIntoView());
  return true;
}

/** Puts the caret at the start of the block's text so `chain()` commands act on it. */
export function selectBlockStart(editor: Editor, ref: BlockRef): void {
  const { state, view } = editor;
  const $inside = state.doc.resolve(Math.min(ref.pos + 1, state.doc.content.size));
  view.dispatch(state.tr.setSelection(TextSelection.near($inside)));
}

export function supportsAttr(node: PMNode, name: string): boolean {
  const attrs = node.type.spec.attrs;
  return Boolean(attrs && name in attrs);
}

export function setBlockAttr(editor: Editor, ref: BlockRef, name: string, value: unknown): boolean {
  if (!supportsAttr(ref.node, name)) return false;
  const { state, view } = editor;
  view.dispatch(state.tr.setNodeMarkup(ref.pos, undefined, { ...ref.node.attrs, [name]: value }));
  return true;
}
