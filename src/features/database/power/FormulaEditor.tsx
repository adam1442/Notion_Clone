import { BookOpen, Check, TriangleAlert } from 'lucide-react';
import {
  useDeferredValue,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { previewFormula } from '@/core/computed/preview';
import { ALL_FUNCTION_NAMES, FUNCTION_DOCS, tokenize, type FnCategory } from '@/core/formula';
import type { Property } from '@/core/model/database';
import { normalizeText } from '@/core/search/normalize';
import type { MessageKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { useDbFormat } from '../format';
import type { DatabaseController } from '../useDatabase';
import { CellDisplay } from '../CellDisplay';
import { formulaMessage, normalizeFormulaDigits, suggestionsAt, typeLabel } from './formulaText';
import power from './power.module.css';

const CATEGORIES: readonly FnCategory[] = ['logic', 'text', 'math', 'date', 'list', 'convert'];

/** Token-class per character; consecutive equal classes are merged into spans (no highlighter dependency). */
function highlight(text: string, error: { start: number; end: number } | null): { text: string; cls: string }[] {
  const classes: string[] = new Array<string>(text.length).fill('');
  const lexed = tokenize(text);
  if (lexed.ok) {
    lexed.tokens.forEach((token, i) => {
      const next = lexed.tokens[i + 1];
      let cls = 'tokPunct';
      if (token.kind === 'num') cls = 'tokNum';
      else if (token.kind === 'str') cls = 'tokStr';
      else if (token.kind === 'kw') cls = 'tokKw';
      else if (token.kind === 'op') cls = 'tokOp';
      else if (token.kind === 'ident') cls = next?.text === '(' && next.start === token.end ? 'tokFn' : 'tokVar';
      for (let k = token.start; k < token.end; k += 1) classes[k] = cls;
    });
  }
  if (error) {
    const end = Math.max(error.end, error.start + 1);
    for (let k = error.start; k < Math.min(end, text.length); k += 1) {
      classes[k] = `${classes[k] ?? ''} tokError`.trim();
    }
    if (error.start >= text.length && text.length > 0) classes[text.length - 1] += ' tokError';
  }
  const out: { text: string; cls: string }[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const cls = classes[i] ?? '';
    const last = out[out.length - 1];
    if (last && last.cls === cls) last.text += text.charAt(i);
    else out.push({ text: text.charAt(i), cls });
  }
  return out;
}

export interface FormulaEditorProps {
  ctrl: DatabaseController;
  prop: Property;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Formula editor dialog: a transparent textarea over a token-highlighted mirror, an ARIA combobox
 * autocomplete (function and property names), a live preview on the first row, inline errors with
 * the failing range underlined, and a searchable, localised function reference.
 * A dialog (not a small popover) because it needs room for the reference panel and keeps focus.
 */
export function FormulaEditor({ ctrl, prop, open, onOpenChange }: FormulaEditorProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {open ? <EditorBody ctrl={ctrl} prop={prop} onClose={() => onOpenChange(false)} /> : null}
    </Dialog.Root>
  );
}

function EditorBody({ ctrl, prop, onClose }: { ctrl: DatabaseController; prop: Property; onClose: () => void }) {
  const t = useT();
  const fmt = useDbFormat();
  const listId = useId();
  const refId = useId();
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState(prop.formula?.expression ?? '');
  const [caret, setCaret] = useState(draft.length);
  const [dismissed, setDismissed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [showRef, setShowRef] = useState(false);
  const [refQuery, setRefQuery] = useState('');
  const deferred = useDeferredValue(draft);

  const preview = useMemo(
    () =>
      previewFormula(deferred, prop.id, ctrl.meta, ctrl.liveRows[0], ctrl.computeWorld, {
        nowMs: ctrl.computeCtx.nowMs,
        locale: ctrl.computeCtx.locale,
      }),
    [deferred, prop.id, ctrl.meta, ctrl.liveRows, ctrl.computeWorld, ctrl.computeCtx],
  );
  const error = preview.error;
  const stale = deferred !== draft;

  const propertyNames = useMemo(
    () => ctrl.meta.properties.filter((p) => p.id !== prop.id).map((p) => p.name),
    [ctrl.meta.properties, prop.id],
  );
  const suggestions = useMemo(
    () => (dismissed ? null : suggestionsAt(draft, caret, propertyNames, ALL_FUNCTION_NAMES, normalizeText)),
    [dismissed, draft, caret, propertyNames],
  );
  const listOpen = suggestions !== null && suggestions.items.length > 0;
  const active = Math.min(activeIndex, Math.max(0, (suggestions?.items.length ?? 1) - 1));

  const segments = useMemo(() => highlight(draft, error), [draft, error]);

  // Auto-grow: the textarea always shows all its text, so the mirror never needs scroll syncing.
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.blockSize = 'auto';
    el.style.blockSize = `${Math.max(el.scrollHeight, 72)}px`;
  }, [draft]);

  const replace = (from: number, to: number, text: string, caretAt: number): void => {
    const next = draft.slice(0, from) + text + draft.slice(to);
    setDraft(next);
    setDismissed(false);
    requestAnimationFrame(() => {
      const el = areaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(from + caretAt, from + caretAt);
      setCaret(from + caretAt);
    });
  };

  const accept = (name: string): void => {
    if (!suggestions) return;
    if (suggestions.kind === 'function') {
      const hasParen = draft.charAt(suggestions.to) === '(';
      replace(suggestions.from, suggestions.to, hasParen ? name : `${name}(`, hasParen ? name.length : name.length + 1);
    } else {
      const quote = suggestions.quote ?? '"';
      const closed = draft.charAt(suggestions.to) === quote;
      const escaped = name.replace(/\\/g, '\\\\').split(quote).join(`\\${quote}`);
      const tail = closed ? '' : `${quote})`;
      replace(suggestions.from, suggestions.to, escaped + tail, escaped.length + (closed ? 1 : tail.length - 1));
    }
  };

  const insertFunction = (name: string): void => {
    const el = areaRef.current;
    const from = el?.selectionStart ?? draft.length;
    const to = el?.selectionEnd ?? draft.length;
    replace(from, to, `${name}(`, name.length + 1);
  };

  const save = (): void => {
    if (error) return;
    ctrl.setFormula(prop.id, draft);
    onClose();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      save();
      return;
    }
    if (listOpen && suggestions) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const count = suggestions.items.length;
        setActiveIndex((active + (event.key === 'ArrowDown' ? 1 : count - 1)) % count);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        const name = suggestions.items[active];
        if (name) {
          event.preventDefault();
          accept(name);
          return;
        }
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation(); // closes the list only, not the dialog
        setDismissed(true);
      }
    }
  };

  const refQueryNorm = normalizeText(refQuery.trim());
  const docs = FUNCTION_DOCS.filter(
    (doc) =>
      refQueryNorm === '' ||
      normalizeText(doc.name).includes(refQueryNorm) ||
      normalizeText(t(`formula.fn.desc.${doc.name}` as MessageKey)).includes(refQueryNorm),
  );

  return (
    <Dialog.Content
      title={t('formula.title', { name: prop.name })}
      description={t('formula.hint')}
      closeLabel={t('common.close')}
      size="lg"
    >
      <div className={power['editor']}>
        <div className={power['editorField']}>
          <pre className={power['mirror']} aria-hidden="true" dir="ltr">
            {segments.map((seg, i) => (
              <span key={i} className={seg.cls.split(' ').map((c) => power[c] ?? '').join(' ')}>
                {seg.text}
              </span>
            ))}
            {'\n'}
          </pre>
          <textarea
            ref={areaRef}
            className={power['textarea']}
            dir="ltr"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            role="combobox"
            aria-label={t('formula.field')}
            aria-expanded={listOpen}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-haspopup="listbox"
            aria-activedescendant={listOpen ? `${listId}-${active}` : undefined}
            aria-invalid={error !== null}
            aria-describedby={`${listId}-status`}
            placeholder={t('formula.placeholder')}
            value={draft}
            onChange={(event) => {
              setDraft(normalizeFormulaDigits(event.target.value));
              setCaret(event.target.selectionStart);
              setDismissed(false);
              setActiveIndex(0);
            }}
            onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
            onKeyDown={onKeyDown}
            onBlur={() => setDismissed(true)}
            onFocus={() => setDismissed(false)}
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the dialog exists to edit this field
            autoFocus
          />
        </div>

        {listOpen && suggestions ? (
          <ul id={listId} role="listbox" aria-label={t('formula.suggestions')} className={power['suggest']}>
            {suggestions.items.slice(0, 8).map((name, i) => (
              // Chosen with the keyboard from the textarea (activedescendant); mousedown is the pointer path.
              <li
                key={name}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                data-active={i === active || undefined}
                className={power['suggestItem']}
                onMouseDown={(event) => {
                  event.preventDefault();
                  accept(name);
                }}
              >
                <code dir="ltr">{name}</code>
                <span className={power['suggestKind']}>
                  {t(suggestions.kind === 'function' ? 'formula.suggest.function' : 'formula.suggest.property')}
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        <div id={`${listId}-status`} className={power['status']} aria-live="polite" data-stale={stale || undefined}>
          {draft.trim() === '' ? (
            <span>{t('formula.hint')}</span>
          ) : error ? (
            <span className={power['statusError']}>
              <TriangleAlert size={14} aria-hidden="true" />
              <span>{`${formulaMessage(t, error)} · ${t('formula.errorAt', { pos: error.start + 1 })}`}</span>
            </span>
          ) : (
            <span className={power['statusOk']}>
              <Check size={14} aria-hidden="true" />
              <span>
                {t('formula.valid')} {t('formula.resultType', { type: typeLabel(t, preview.type) })}
              </span>
            </span>
          )}
        </div>

        <div className={power['preview']}>
          <span className={power['previewLabel']}>{t('formula.preview')}</span>
          {ctrl.liveRows[0] === undefined ? (
            <span className={styles_muted}>{t('formula.previewNone')}</span>
          ) : error || draft.trim() === '' ? (
            <span className={styles_muted}>{t('formula.previewEmpty')}</span>
          ) : preview.value === null ? (
            <span className={styles_muted}>{t('formula.previewEmpty')}</span>
          ) : (
            <span className={power['previewValue']}>
              <CellDisplay
                prop={{
                  ...prop,
                  type: 'formula',
                  derivedType:
                    preview.type === 'number'
                      ? 'number'
                      : preview.type === 'boolean'
                        ? 'checkbox'
                        : preview.type === 'date'
                          ? 'date'
                          : 'text',
                }}
                value={preview.value}
                rowTitle={ctrl.liveRows[0].title}
                fmt={fmt}
                wrap
              />
            </span>
          )}
        </div>

        <div className={power['editorActions']}>
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={showRef}
            aria-controls={refId}
            onClick={() => setShowRef((v) => !v)}
          >
            <BookOpen size={14} aria-hidden="true" />
            {showRef ? t('formula.reference.hide') : t('formula.reference')}
          </Button>
          <span className={power['spacer']} />
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t('formula.cancel')}
          </Button>
          <Button variant="primary" size="sm" disabled={error !== null && draft.trim() !== ''} onClick={save}>
            {t('formula.save')}
          </Button>
        </div>

        {showRef ? (
          <section id={refId} className={power['reference']} aria-label={t('formula.reference')}>
            <input
              className={power['refSearch']}
              type="search"
              dir="auto"
              aria-label={t('formula.fn.search')}
              placeholder={t('formula.fn.search')}
              value={refQuery}
              onChange={(event) => setRefQuery(event.target.value)}
            />
            {docs.length === 0 ? <p className={power['refEmpty']}>{t('formula.fn.none')}</p> : null}
            {CATEGORIES.map((category) => {
              const items = docs.filter((d) => d.category === category);
              if (items.length === 0) return null;
              return (
                <div key={category} role="group" aria-label={t(`formula.cat.${category}` as MessageKey)}>
                  <h3 className={power['refHeading']}>{t(`formula.cat.${category}` as MessageKey)}</h3>
                  <ul className={power['refList']}>
                    {items.map((doc) => (
                      <li key={doc.name}>
                        <button
                          type="button"
                          className={power['refItem']}
                          aria-label={t('formula.fn.insert', { name: doc.name })}
                          onClick={() => insertFunction(doc.name)}
                        >
                          <code dir="ltr" className={power['refSig']}>
                            {doc.signature}
                          </code>
                          <span className={power['refDesc']}>
                            {t(`formula.fn.desc.${doc.name}` as MessageKey)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </section>
        ) : null}
      </div>
    </Dialog.Content>
  );
}

const styles_muted = power['muted'] ?? '';
