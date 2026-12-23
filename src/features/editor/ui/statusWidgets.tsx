import { StatusText } from '@/shell/StatusBar';
import { showMenuBelow, menuSeparator, type MenuItem } from '@/ui/menuStore';
import { notify } from '@/state/notifications.store';
import { encodingLabel, ENCODINGS } from '../io/encoding';
import { languageInfo, listLanguages } from '../languages/languageRegistry';
import { getMonaco } from '../monaco/loader';
import { docKey, getDoc, markManualLanguage, reloadDoc, useDocs, type DocState } from '../service/documents';
import { useGroups } from '../service/groupsStore';
import { saveDoc } from '../service/saveService';
import { openGoToLine, useCaret } from '../service/uiState';
import type { MouseEvent as ReactMouseEvent } from 'react';

/** The focused group's active document (state + path), or undefined. */
function useActiveDoc(): DocState | undefined {
  const path = useGroups((s) => s.groups[s.focused]?.active ?? null);
  return useDocs((s) => (path ? s.docs[docKey(path)] : undefined));
}

const open = (e: ReactMouseEvent<HTMLElement>, items: MenuItem[]): void => showMenuBelow(e.currentTarget, items);

export function CaretWidget() {
  const doc = useActiveDoc();
  const { line, column, selChars, selLines } = useCaret();
  if (!doc) return null;
  const sel = selChars > 0 ? ` (${selChars} char${selChars === 1 ? '' : 's'}${selLines > 1 ? `, ${selLines} line breaks`.replace(String(selLines), String(selLines - 1)) : ''})` : '';
  return (
    <StatusText tooltip="Go to line:column (Ctrl+G)" onClick={openGoToLine}>
      {line}:{column}
      {sel}
    </StatusText>
  );
}

export function EolWidget() {
  const doc = useActiveDoc();
  if (!doc) return null;
  const set = (eol: 'LF' | 'CRLF') => (): void => {
    const m = getMonaco();
    const model = getDoc(doc.path)?.model;
    if (m && model) model.pushEOL(eol === 'LF' ? m.editor.EndOfLineSequence.LF : m.editor.EndOfLineSequence.CRLF);
  };
  return (
    <StatusText
      tooltip="Line separator"
      onClick={(e) =>
        open(e, [
          { id: 'lf', label: 'LF (Unix, macOS)', checked: doc.eol === 'LF', disabled: doc.readOnly, run: set('LF') },
          { id: 'crlf', label: 'CRLF (Windows)', checked: doc.eol === 'CRLF', disabled: doc.readOnly, run: set('CRLF') },
        ])
      }
    >
      {doc.eol}
    </StatusText>
  );
}

export function EncodingWidget() {
  const doc = useActiveDoc();
  if (!doc) return null;
  const reload = ENCODINGS.map<MenuItem>((e) => ({
    id: `reload-${e.id}`,
    label: e.label,
    checked: e.id === doc.encoding,
    run: () => {
      if (doc.dirty) return void notify({ kind: 'warning', title: 'Reload in encoding', message: 'Save or revert your changes first.', timeoutMs: 3000 });
      void reloadDoc(doc.path, e.id);
    },
  }));
  const saveWith = ENCODINGS.map<MenuItem>((e) => ({
    id: `save-${e.id}`,
    label: e.label,
    checked: e.id === doc.encoding,
    disabled: doc.readOnly,
    run: () => void saveDoc(doc.path, { encoding: e.id, raw: true }),
  }));
  return (
    <StatusText
      tooltip="File encoding"
      onClick={(e) =>
        open(e, [
          { id: 'reload', label: 'Reload in Encoding', submenu: reload },
          { id: 'save', label: 'Save with Encoding', submenu: saveWith },
          menuSeparator('s'),
          {
            id: 'bom', label: 'Write BOM', checked: doc.bom, disabled: doc.readOnly || doc.encoding === 'windows-1256' || doc.encoding === 'windows-1252' || doc.encoding === 'iso-8859-6',
            run: () => void saveDoc(doc.path, { bom: !doc.bom, raw: true }),
          },
        ])
      }
    >
      {encodingLabel(doc.encoding, doc.bom)}
    </StatusText>
  );
}

export function IndentWidget() {
  const doc = useActiveDoc();
  if (!doc) return null;
  const apply = (insertSpaces: boolean, tabSize: number) => (): void => {
    getDoc(doc.path)?.model.updateOptions({ insertSpaces, tabSize, indentSize: tabSize });
  };
  const sizes = [2, 4, 8];
  return (
    <StatusText
      tooltip="Indentation"
      onClick={(e) =>
        open(e, [
          ...sizes.map<MenuItem>((n) => ({ id: `sp${n}`, label: `${n} spaces`, checked: doc.insertSpaces && doc.tabSize === n, run: apply(true, n) })),
          menuSeparator('s'),
          ...sizes.map<MenuItem>((n) => ({ id: `tab${n}`, label: `Tab size ${n}`, checked: !doc.insertSpaces && doc.tabSize === n, run: apply(false, n) })),
          menuSeparator('s2'),
          { id: 'detect', label: 'Detect Indentation from Content', run: () => getDoc(doc.path)?.model.detectIndentation(doc.insertSpaces, doc.tabSize) },
        ])
      }
    >
      {doc.insertSpaces ? `${doc.tabSize} spaces` : `Tab ${doc.tabSize}`}
    </StatusText>
  );
}

export function LanguageWidget() {
  const doc = useActiveDoc();
  if (!doc) return null;
  return (
    <StatusText
      tooltip="Language mode"
      onClick={(e) =>
        open(
          e,
          listLanguages().map<MenuItem>((l) => ({
            id: l.id,
            label: l.label,
            checked: l.id === doc.languageId,
            run: () => {
              const m = getMonaco();
              const model = getDoc(doc.path)?.model;
              if (m && model) {
                markManualLanguage(doc.path);
                m.editor.setModelLanguage(model, l.id);
              }
            },
          })),
        )
      }
    >
      {languageInfo(doc.languageId).label}
    </StatusText>
  );
}

export function ReadOnlyWidget() {
  const doc = useActiveDoc();
  if (!doc?.readOnly) return null;
  return <StatusText tooltip={doc.large === 'huge' ? 'File is too large to edit' : 'Read-only file'}>🔒 Read-only</StatusText>;
}

export function PersianWidget() {
  const doc = useActiveDoc();
  if (!doc?.persian) return null;
  return <StatusText tooltip="Persian text detected: monospace optimizations are off so caret and selection stay aligned">فا Persian</StatusText>;
}
