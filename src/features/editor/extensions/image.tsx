import { mergeAttributes, Node } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type Editor,
  type NodeViewProps,
} from '@tiptap/react';
import { ImageOff, Pencil } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useT, useDirection } from '@/i18n/useT';
import { useUiStore } from '@/store/uiStore';
import { freshImages, getAssetUrl, isImageFile, storeImage } from '../assets';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    image: {
      /** Opens the native file picker and inserts the chosen image(s). */
      pickImage: () => ReturnType;
    };
  }
}

const MIN_WIDTH = 80;

export interface ImageOptions {
  getPageId: () => string;
}

/** Stores image files as assets and inserts image blocks at the selection. */
export async function insertImageFiles(
  editor: Editor,
  files: readonly File[],
  pageId: string,
  position?: number,
): Promise<void> {
  for (const file of files.filter(isImageFile)) {
    try {
      const assetId = await storeImage(file, pageId);
      freshImages.add(assetId);
      const content = { type: 'image', attrs: { assetId, alt: null } };
      const chain = editor.chain().focus();
      (position === undefined
        ? chain.insertContent(content)
        : chain.insertContentAt(position, content)
      ).run();
    } catch (error) {
      useUiStore.getState().pushToast({
        key: error instanceof RangeError ? 'ed.image.tooLarge' : 'toast.persistFailed',
        tone: 'danger',
      });
    }
  }
}

function ImageView({ node, updateAttributes, selected, editor }: NodeViewProps) {
  const t = useT();
  const rtl = useDirection() === 'rtl';
  const assetId = typeof node.attrs['assetId'] === 'string' ? node.attrs['assetId'] : null;
  const src = typeof node.attrs['src'] === 'string' ? node.attrs['src'] : null;
  const alt = typeof node.attrs['alt'] === 'string' ? node.attrs['alt'] : null;
  const caption = typeof node.attrs['caption'] === 'string' ? node.attrs['caption'] : '';
  const width = typeof node.attrs['width'] === 'number' ? node.attrs['width'] : null;
  const key = assetId ?? src ?? '';

  const [url, setUrl] = useState<string | null>(src);
  const [failed, setFailed] = useState(false);
  const [editingAlt, setEditingAlt] = useState(false);
  const [altDraft, setAltDraft] = useState(alt ?? '');
  const [captionDraft, setCaptionDraft] = useState(caption);
  const [liveWidth, setLiveWidth] = useState<number | null>(null);
  const figureRef = useRef<HTMLElement>(null);
  const altRef = useRef<HTMLInputElement>(null);
  const needsAlt = alt === null;

  useEffect(() => {
    let alive = true;
    if (assetId) {
      void getAssetUrl(assetId).then((resolved) => {
        if (!alive) return;
        setUrl(resolved);
        setFailed(resolved === null);
      });
    }
    return () => {
      alive = false;
    };
  }, [assetId]);

  useEffect(() => setCaptionDraft(caption), [caption]);

  // The alt prompt is mandatory for new images: move focus into it right after the insert.
  useEffect(() => {
    if (!needsAlt || !freshImages.delete(key)) return;
    // TipTap's `focus()` re-focuses the editor on the next animation frame; wait it out.
    const id = setTimeout(() => altRef.current?.focus(), 80);
    return () => clearTimeout(id);
  }, [needsAlt, key]);

  const saveAlt = (value: string): void => {
    updateAttributes({ alt: value });
    setEditingAlt(false);
    editor.commands.focus();
  };

  const maxWidth = (): number => figureRef.current?.parentElement?.clientWidth ?? 900;
  const current = liveWidth ?? width;

  const onResizeDown = (event: PointerEvent<HTMLDivElement>): void => {
    event.preventDefault();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startWidth = figureRef.current?.querySelector('img')?.clientWidth ?? maxWidth();
    // The handle sits on the inline-end edge, so dragging towards it grows the image in both directions.
    const direction = rtl ? -1 : 1;
    const move = (e: globalThis.PointerEvent): void => {
      const next = startWidth + (e.clientX - startX) * direction;
      setLiveWidth(Math.round(Math.max(MIN_WIDTH, Math.min(maxWidth(), next))));
    };
    const up = (e: globalThis.PointerEvent): void => {
      target.releasePointerCapture(e.pointerId);
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      setLiveWidth((final) => {
        if (final !== null) updateAttributes({ width: final });
        return null;
      });
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
  };

  const onResizeKey = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step = event.shiftKey ? 64 : 16;
    const grow =
      event.key === (rtl ? 'ArrowLeft' : 'ArrowRight')
        ? 1
        : event.key === (rtl ? 'ArrowRight' : 'ArrowLeft')
          ? -1
          : 0;
    if (grow === 0) return;
    event.preventDefault();
    event.stopPropagation();
    const base = current ?? figureRef.current?.querySelector('img')?.clientWidth ?? maxWidth();
    updateAttributes({
      width: Math.round(Math.max(MIN_WIDTH, Math.min(maxWidth(), base + grow * step))),
    });
  };

  const showAltForm = needsAlt || editingAlt;

  return (
    <NodeViewWrapper className="dc-image" data-selected={selected ? 'true' : undefined}>
      <figure ref={figureRef} className="dc-figure" contentEditable={false}>
        <div
          className="dc-image-frame"
          style={current ? { inlineSize: `${current}px` } : undefined}
        >
          {url && !failed ? (
            <img
              className="dc-img"
              src={url}
              alt={alt ?? ''}
              draggable={false}
              onError={() => setFailed(true)}
            />
          ) : (
            <div className="dc-image-missing" role="img" aria-label={t('ed.image.loadFailed')}>
              <ImageOff size={20} aria-hidden="true" />
              <span>{t('ed.image.loadFailed')}</span>
            </div>
          )}
          <div
            className="dc-resize"
            role="slider"
            tabIndex={0}
            aria-label={t('ed.image.resize')}
            aria-valuemin={MIN_WIDTH}
            aria-valuemax={Math.round(maxWidth())}
            aria-valuenow={Math.round(current ?? maxWidth())}
            onPointerDown={onResizeDown}
            onKeyDown={onResizeKey}
          />
          {!showAltForm ? (
            <button
              type="button"
              className="dc-alt-edit"
              aria-label={t('ed.image.editAlt')}
              onClick={() => {
                setAltDraft(alt ?? '');
                setEditingAlt(true);
              }}
            >
              <Pencil size={13} aria-hidden="true" />
              <span>{alt === '' ? t('ed.image.decorativeBadge') : 'ALT'}</span>
            </button>
          ) : null}
        </div>

        {showAltForm ? (
          <form
            className="dc-alt-form"
            onSubmit={(event) => {
              event.preventDefault();
              saveAlt(altDraft.trim());
            }}
          >
            <label className="dc-alt-label">
              <span>{t('ed.image.altPrompt')}</span>
              <input
                ref={altRef}
                className="dc-field"
                dir="auto"
                value={altDraft}
                aria-label={t('ed.image.altLabel')}
                onChange={(event) => setAltDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && !needsAlt) {
                    event.stopPropagation();
                    setEditingAlt(false);
                    editor.commands.focus();
                  }
                }}
              />
            </label>
            <button
              type="submit"
              className="dc-btn dc-btn-primary"
              disabled={altDraft.trim() === ''}
            >
              {t('ed.image.altSave')}
            </button>
            <button type="button" className="dc-btn" onClick={() => saveAlt('')}>
              {t('ed.image.decorative')}
            </button>
          </form>
        ) : null}

        <figcaption className="dc-caption">
          <input
            className="dc-caption-input"
            dir="auto"
            value={captionDraft}
            placeholder={t('ed.image.captionPlaceholder')}
            aria-label={t('ed.image.caption')}
            onChange={(event) => setCaptionDraft(event.target.value)}
            onBlur={() => {
              if (captionDraft !== caption) updateAttributes({ caption: captionDraft });
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                updateAttributes({ caption: captionDraft });
                editor.commands.focus();
              }
            }}
          />
        </figcaption>
      </figure>
    </NodeViewWrapper>
  );
}

/**
 * Image block. Binary data lives in the Dexie `assets` table (`assetId`); `src` is only used for
 * external/pasted URLs. `alt` is `null` until the author answers the (required) alt-text prompt;
 * an empty string means "decorative" and is a deliberate answer.
 */
export const ImageBlock = Node.create<ImageOptions>({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: false,
  selectable: true,

  addOptions() {
    return { getPageId: () => '' };
  },

  addAttributes() {
    return {
      assetId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-asset-id'),
        renderHTML: (attrs: Record<string, unknown>) =>
          attrs['assetId'] ? { 'data-asset-id': String(attrs['assetId']) } : {},
      },
      src: {
        default: null,
        parseHTML: (el: HTMLElement) => {
          const value = el.getAttribute('src');
          return value && /^(https?:|data:image\/)/i.test(value) ? value : null;
        },
        renderHTML: (attrs: Record<string, unknown>) =>
          attrs['src'] ? { src: String(attrs['src']) } : {},
      },
      alt: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('alt'),
        renderHTML: (attrs: Record<string, unknown>) =>
          typeof attrs['alt'] === 'string' ? { alt: attrs['alt'] } : {},
      },
      caption: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-caption') ?? '',
        renderHTML: (attrs: Record<string, unknown>) =>
          attrs['caption'] ? { 'data-caption': String(attrs['caption']) } : {},
      },
      width: {
        default: null,
        parseHTML: (el: HTMLElement) => {
          const value = Number(el.getAttribute('data-width'));
          return Number.isFinite(value) && value > 0 ? value : null;
        },
        renderHTML: (attrs: Record<string, unknown>) =>
          typeof attrs['width'] === 'number' ? { 'data-width': String(attrs['width']) } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'img[src]' }, { tag: 'img[data-asset-id]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['img', mergeAttributes(HTMLAttributes, { 'data-type': 'image' })];
  },

  addCommands() {
    return {
      pickImage:
        () =>
        ({ editor }) => {
          const input = document.createElement('input');
          input.type = 'file';
          input.accept = 'image/*';
          input.multiple = true;
          input.addEventListener('change', () => {
            void insertImageFiles(
              editor as Editor,
              [...(input.files ?? [])],
              this.options.getPageId(),
            );
          });
          input.click();
          return true;
        },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
});
