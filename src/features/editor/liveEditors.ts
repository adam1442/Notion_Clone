import type { Editor, JSONContent } from '@tiptap/core';
import type { ID } from '@/core/model/types';
import { useWorkspaceStore } from '@/store/workspaceStore';

/**
 * Registry of the editors that are currently mounted (one per visible page, so up to two with split view).
 * Why it exists: the editor owns its live document, so anything that changes a page's content from outside
 * (restoring a version, ticking a task on My Day, Quick Capture) must go THROUGH the mounted editor, or the
 * editor's next autosave would silently overwrite the change. With no editor mounted the store is written
 * directly. Going through `setContent(doc, true)` also makes the change a normal, undoable transaction.
 */
const live = new Map<ID, Editor>();

export function registerLiveEditor(pageId: ID, editor: Editor): () => void {
  live.set(pageId, editor);
  return () => {
    if (live.get(pageId) === editor) live.delete(pageId);
  };
}

export function getLiveEditor(pageId: ID): Editor | undefined {
  const editor = live.get(pageId);
  return editor && !editor.isDestroyed ? editor : undefined;
}

/** Replaces a page's document, wherever it currently lives. */
export async function applyPageContent(pageId: ID, doc: unknown): Promise<void> {
  const editor = getLiveEditor(pageId);
  if (editor) {
    editor.commands.setContent(doc as JSONContent, true);
  } else {
    useWorkspaceStore.getState().setContent(pageId, () => doc);
  }
  await useWorkspaceStore.getState().flushContent();
}
