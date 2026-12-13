import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
import { ReplaceStep } from '@tiptap/pm/transform';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { detectDirection, type Direction } from '@/core/editor/direction';

/**
 * Per-block automatic direction (the Persian/English differentiator).
 *
 * Text blocks (paragraph, heading) render `dir="auto"`, so the browser resolves the first strong
 * character natively (zero JS per keystroke). Containers (list items, lists, quotes, callouts,
 * toggles, tables) cannot use `dir="auto"`: HTML skips descendants that carry their own `dir`,
 * so a list of `<p dir=auto>` would never resolve. A ProseMirror plugin therefore decorates
 * containers with the direction of their first strong character (core/editor/direction.ts), so
 * gutters, bullets, checkboxes and callout icons mirror per block. A user override stored in the
 * `dir` attribute always wins. Empty blocks have no strong character, so they get the UI
 * direction as fallback (a new line in a Persian workspace starts on the right).
 *
 * Performance: first-strong results are cached per immutable ProseMirror node (WeakMap), and a
 * typing edit inside a non-empty top-level text block only maps the existing decorations.
 */

const TEXT_BLOCKS = ['paragraph', 'heading'];
const CONTAINERS = [
  'bulletList',
  'orderedList',
  'taskList',
  'listItem',
  'taskItem',
  'blockquote',
  'callout',
  'toggle',
  'table',
];
const CONTAINER_SET = new Set(CONTAINERS);

const SCAN_LIMIT = 400; // characters examined when looking for the first strong character
const cache = new WeakMap<PMNode, Direction | null>();

function firstStrong(node: PMNode): Direction | null {
  const hit = cache.get(node);
  if (hit !== undefined) return hit;
  let result: Direction | null = null;
  if (node.isTextblock) {
    result = detectDirection(node.textBetween(0, Math.min(node.content.size, SCAN_LIMIT), ' '));
  } else if (!node.isLeaf) {
    for (let i = 0; i < node.childCount && result === null; i += 1) {
      result = firstStrong(node.child(i));
    }
  }
  cache.set(node, result);
  return result;
}

export function buildDirectionDecorations(doc: PMNode, fallback: Direction): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.isTextblock) {
      // A *class*, never a `dir` attribute: when a node decoration disappears ProseMirror removes
      // every attribute it had set, which would also delete the `dir="auto"` rendered by toDOM
      // and leave the typed paragraph with no direction at all.
      if (fallback === 'rtl' && node.content.size === 0 && !(node.attrs['dir'] as unknown)) {
        decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: 'dc-empty-rtl' }));
      }
      return false;
    }
    if (CONTAINER_SET.has(node.type.name)) {
      const explicit = node.attrs['dir'] as Direction | null | undefined;
      const dir = explicit ?? firstStrong(node) ?? fallback;
      decorations.push(Decoration.node(pos, pos + node.nodeSize, { dir }));
    }
    return true;
  });
  return DecorationSet.create(doc, decorations);
}

/**
 * True when the transaction only edited text inside one non-empty top-level text block (before
 * and after). Such an edit cannot change any container's direction nor add/remove decorations.
 */
function isLocalTopLevelTextEdit(tr: Transaction): boolean {
  if (tr.steps.length === 0) return false;
  for (let i = 0; i < tr.steps.length; i += 1) {
    const step = tr.steps[i];
    const before = tr.docs[i];
    if (!(step instanceof ReplaceStep) || !before) return false;
    const { from, to } = step as unknown as { from: number; to: number };
    const $from = before.resolve(from);
    const $to = before.resolve(to);
    if (!$from.sameParent($to) || !$from.parent.isTextblock || $from.depth !== 1) return false;
    if ($from.parent.content.size === 0) return false;
    const slice = step.slice;
    if (slice.openStart !== 0 || slice.openEnd !== 0) return false;
    let inlineOnly = true;
    slice.content.forEach((child) => {
      if (!child.isInline) inlineOnly = false;
    });
    if (!inlineOnly) return false;
    // The block must still be non-empty afterwards (checked on the final doc below).
  }
  const { $from } = tr.selection;
  return $from.depth === 1 && $from.parent.isTextblock && $from.parent.content.size > 0;
}

export interface DirectionOptions {
  /** Direction used by blocks with no strong character (the UI direction). */
  getFallback: () => Direction;
}

export const directionPluginKey = new PluginKey<DecorationSet>('daftarDirection');

export const DirectionExtension = Extension.create<DirectionOptions>({
  name: 'direction',

  addOptions() {
    return { getFallback: () => 'ltr' };
  },

  addGlobalAttributes() {
    const parse = (element: HTMLElement): Direction | null => {
      const value = element.getAttribute('dir');
      return value === 'ltr' || value === 'rtl' ? value : null;
    };
    return [
      {
        types: TEXT_BLOCKS,
        attributes: {
          dir: {
            default: null,
            parseHTML: parse,
            // Text blocks always carry a dir: an explicit override or the browser's auto-detection.
            renderHTML: (attributes) => ({
              dir: (attributes['dir'] as Direction | null) ?? 'auto',
            }),
          },
        },
      },
      {
        types: CONTAINERS,
        attributes: {
          dir: {
            default: null,
            parseHTML: parse,
            renderHTML: (attributes) =>
              attributes['dir'] ? { dir: attributes['dir'] as Direction } : {},
          },
        },
      },
    ];
  },

  addProseMirrorPlugins() {
    const { getFallback } = this.options;
    return [
      new Plugin<DecorationSet>({
        key: directionPluginKey,
        state: {
          init: (_config, state) => buildDirectionDecorations(state.doc, getFallback()),
          apply: (tr, old, _oldState, newState) => {
            if (!tr.docChanged) return old;
            if (isLocalTopLevelTextEdit(tr)) return old.map(tr.mapping, tr.doc);
            return buildDirectionDecorations(newState.doc, getFallback());
          },
        },
        props: {
          decorations(state) {
            return directionPluginKey.getState(state) ?? null;
          },
        },
      }),
    ];
  },
});
