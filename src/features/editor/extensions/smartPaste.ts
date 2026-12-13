import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { isSingleUrl, looksLikeMarkdown, markdownToBlocks } from '@/core/editor/markdown';
import { normalizeUrl } from '@/core/editor/url';
import { insertImageFiles } from './image';

const SEMANTIC_HTML = /<(h[1-6]|ul|ol|li|table|blockquote|pre|img|p|div)[\s>]/i;

/**
 * Cleans clipboard HTML before ProseMirror parses it into blocks:
 * drops metadata/scripts and unwraps Google Docs' fake `<b font-weight:normal>` wrapper (which
 * would otherwise turn the whole paste bold).
 */
export function cleanPastedHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('meta, style, script, title, link').forEach((el) => el.remove());
  doc.querySelectorAll('b[id^="docs-internal-guid"]').forEach((el) => {
    el.replaceWith(...Array.from(el.childNodes));
  });
  doc.querySelectorAll('br.Apple-interchange-newline').forEach((el) => el.remove());
  return doc.body.innerHTML;
}

export interface SmartPasteOptions {
  getPageId: () => string;
}

/**
 * Paste pipeline, in order:
 *  1. image files → image blocks (stored as assets)
 *  2. a single URL over selected text → link on that text; a URL with no selection → linked text
 *  3. plain text (or HTML with no structure) that looks like Markdown → real blocks
 *  4. everything else: ProseMirror's own HTML → blocks parsing (after `cleanPastedHtml`)
 * Inside a code block, pastes are always literal.
 */
export const SmartPaste = Extension.create<SmartPasteOptions>({
  name: 'smartPaste',

  addOptions() {
    return { getPageId: () => '' };
  },

  addProseMirrorPlugins() {
    const editor = this.editor;
    const getPageId = this.options.getPageId;
    return [
      new Plugin({
        key: new PluginKey('daftarSmartPaste'),
        props: {
          transformPastedHTML: cleanPastedHtml,

          handlePaste: (view, event) => {
            const data = event.clipboardData;
            if (!data) return false;

            const files = [...data.files].filter((f) => f.type.startsWith('image/'));
            if (files.length > 0) {
              event.preventDefault();
              void insertImageFiles(editor, files, getPageId());
              return true;
            }

            if (editor.isActive('codeBlock')) return false;
            const text = data.getData('text/plain');
            const html = data.getData('text/html');
            if (text === '') return false;

            if (isSingleUrl(text)) {
              const href = normalizeUrl(text);
              if (href) {
                const chain = editor.chain().focus();
                if (!view.state.selection.empty) chain.setLink({ href }).run();
                else
                  chain
                    .insertContent({
                      type: 'text',
                      text: text.trim(),
                      marks: [{ type: 'link', attrs: { href } }],
                    })
                    .run();
                return true;
              }
            }

            const fromCodeEditor = data.types.includes('vscode-editor-data');
            const plainEnough = html === '' || fromCodeEditor || !SEMANTIC_HTML.test(html);
            if (plainEnough && looksLikeMarkdown(text)) {
              editor.chain().focus().insertContent(markdownToBlocks(text)).run();
              return true;
            }
            return false;
          },

          handleDrop: (view, event, _slice, moved) => {
            if (moved) return false;
            const files = [...(event.dataTransfer?.files ?? [])].filter((f) =>
              f.type.startsWith('image/'),
            );
            if (files.length === 0) return false;
            event.preventDefault();
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
            void insertImageFiles(editor, files, getPageId(), at?.pos);
            return true;
          },
        },
      }),
    ];
  },
});
