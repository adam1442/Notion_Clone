import { ReactRenderer, type Editor } from '@tiptap/react';
import type { SuggestionKeyDownProps, SuggestionProps } from '@tiptap/suggestion';
import { useUiStore } from '@/store/uiStore';
import {
  SuggestionPopup,
  type PopupEntry,
  type PopupHandle,
  type PopupProps,
} from './SuggestionPopup';

/**
 * TipTap's Suggestion plugin has no "dismiss until the next trigger" notion: after Escape the
 * match would immediately re-open. `Dismissal` remembers the trigger position that the user
 * closed; the plugin's `allow` hook consults it.
 */
export class Dismissal {
  private from: number | null = null;
  set(from: number): void {
    this.from = from;
  }
  isDismissed(from: number): boolean {
    return this.from === from;
  }
  /** A selection far away from the dismissed trigger means a fresh start. */
  resetIfFar(pos: number): void {
    if (this.from !== null && Math.abs(pos - this.from) > 80) this.from = null;
  }
  reset(): void {
    this.from = null;
  }
}

export interface RenderConfig<I> {
  listboxId: string;
  toEntry: (item: I) => PopupEntry;
  label: () => string;
  empty: () => string;
  announce: (count: number) => string;
  dismissal: Dismissal;
}

type Handle = ReactRenderer<PopupHandle, PopupProps>;

/** Wires the editor DOM as an ARIA combobox for the lifetime of one suggestion session. */
function setCombobox(
  editor: Editor,
  listboxId: string,
  active: string | null,
  open: boolean,
): void {
  const dom = editor.view.dom;
  if (open) {
    dom.setAttribute('role', 'combobox');
    dom.setAttribute('aria-expanded', 'true');
    dom.setAttribute('aria-controls', listboxId);
    dom.setAttribute('aria-haspopup', 'listbox');
    dom.setAttribute('aria-autocomplete', 'list');
    dom.removeAttribute('aria-multiline');
    if (active) dom.setAttribute('aria-activedescendant', active);
    else dom.removeAttribute('aria-activedescendant');
  } else {
    dom.setAttribute('role', 'textbox');
    dom.setAttribute('aria-multiline', 'true');
    for (const attr of [
      'aria-expanded',
      'aria-controls',
      'aria-haspopup',
      'aria-autocomplete',
      'aria-activedescendant',
    ]) {
      dom.removeAttribute(attr);
    }
  }
}

export function createSuggestionRender<I extends { id: string }>(config: RenderConfig<I>) {
  return () => {
    let renderer: Handle | null = null;
    let lastCount = -1;

    const propsFor = (props: SuggestionProps<I, I>): PopupProps => ({
      entries: props.items.map(config.toEntry),
      anchor: props.clientRect?.() ?? null,
      listboxId: config.listboxId,
      label: config.label(),
      emptyText: config.empty(),
      onSelect: (id) => {
        const item = props.items.find((candidate) => candidate.id === id);
        if (item) props.command(item);
      },
      onActiveChange: (optionId) => setCombobox(props.editor, config.listboxId, optionId, true),
    });

    const announce = (count: number): void => {
      if (count === lastCount) return;
      lastCount = count;
      useUiStore.getState().announce(config.announce(count));
    };

    return {
      onStart: (props: SuggestionProps<I, I>) => {
        renderer = new ReactRenderer(SuggestionPopup, {
          props: propsFor(props),
          editor: props.editor,
        });
        document.body.append(renderer.element);
        setCombobox(props.editor, config.listboxId, null, true);
        announce(props.items.length);
      },
      onUpdate: (props: SuggestionProps<I, I>) => {
        renderer?.updateProps(propsFor(props));
        announce(props.items.length);
      },
      onKeyDown: ({ event, view, range }: SuggestionKeyDownProps): boolean => {
        if (event.key === 'Escape') {
          config.dismissal.set(range.from);
          // An empty transaction makes the plugin re-evaluate `allow` and exit.
          view.dispatch(view.state.tr);
          return true;
        }
        return renderer?.ref?.onKeyDown(event) ?? false;
      },
      onExit: (props: SuggestionProps<I, I>) => {
        renderer?.destroy();
        renderer?.element.remove();
        renderer = null;
        lastCount = -1;
        setCombobox(props.editor, config.listboxId, null, false);
      },
    };
  };
}
