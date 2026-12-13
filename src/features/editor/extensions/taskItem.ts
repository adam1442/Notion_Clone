import TaskItem, { type TaskItemOptions } from '@tiptap/extension-task-item';
import { mergeAttributes } from '@tiptap/core';

let sequence = 0;

export interface DaftarTaskItemOptions extends TaskItemOptions {
  /** Accessible name used when the task has no text yet (read lazily: the language can change). */
  getEmptyLabel: () => string;
}

/**
 * TipTap's task item renders an unlabeled checkbox. This version renders a real, labelled
 * checkbox: its name is the task text (aria-labelledby → content) and falls back to `getEmptyLabel()`.
 * The `dir` attribute is *not* written here: the direction plugin decorates every task item,
 * so the checkbox sits on the correct side per item (flex row follows the item's direction).
 */
export const DaftarTaskItem = TaskItem.extend<DaftarTaskItemOptions>({
  addOptions() {
    return { ...this.parent?.(), getEmptyLabel: () => 'To-do' } as DaftarTaskItemOptions;
  },

  addNodeView() {
    return ({ node, HTMLAttributes, getPos, editor }) => {
      sequence += 1;
      const contentId = `task-text-${sequence}`;
      const listItem = document.createElement('li');
      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      const content = document.createElement('div');
      const getEmptyLabel = this.options.getEmptyLabel;

      label.contentEditable = 'false';
      checkbox.type = 'checkbox';
      content.id = contentId;
      content.className = 'dc-task-content';
      label.append(checkbox);
      listItem.append(label, content);

      const syncName = (current: typeof node): void => {
        if (current.textContent.trim() !== '') {
          checkbox.setAttribute('aria-labelledby', contentId);
          checkbox.removeAttribute('aria-label');
        } else {
          checkbox.removeAttribute('aria-labelledby');
          checkbox.setAttribute('aria-label', getEmptyLabel());
        }
      };

      checkbox.addEventListener('mousedown', (event) => event.preventDefault());
      checkbox.addEventListener('change', () => {
        const checked = checkbox.checked;
        if (!editor.isEditable) {
          checkbox.checked = !checked;
          return;
        }
        if (typeof getPos !== 'function') return;
        editor
          .chain()
          .focus(undefined, { scrollIntoView: false })
          .command(({ tr }) => {
            const pos = getPos();
            if (typeof pos !== 'number') return false;
            tr.setNodeMarkup(pos, undefined, { ...tr.doc.nodeAt(pos)?.attrs, checked });
            return true;
          })
          .run();
      });

      for (const [key, value] of Object.entries(
        mergeAttributes({ 'data-type': this.name }, HTMLAttributes),
      )) {
        if (key !== 'dir') listItem.setAttribute(key, String(value));
      }
      listItem.dataset['checked'] = String(Boolean(node.attrs['checked']));
      checkbox.checked = Boolean(node.attrs['checked']);
      syncName(node);

      return {
        dom: listItem,
        contentDOM: content,
        update: (updated) => {
          if (updated.type !== node.type) return false;
          listItem.dataset['checked'] = String(Boolean(updated.attrs['checked']));
          checkbox.checked = Boolean(updated.attrs['checked']);
          syncName(updated);
          return true;
        },
      };
    };
  },
}).configure({ nested: true });
