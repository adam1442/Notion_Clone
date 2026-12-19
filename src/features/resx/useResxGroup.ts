import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getSetting } from '@/features/settings/api';
import { readFileText, writeFileText } from '@/features/project/msbuildxml/io';
import { notify } from '@/state/notifications.store';
import { resxVersion } from './customEditor';
import { generateDesignerFor, shouldAutoGenerate } from './designerService';
import { parseResx, type ResxDoc } from './resxDoc';
import { addEntry, cultureSkeleton, removeEntry, renameEntry, setComment, setValue, type InsertOrder } from './resxEdit';
import { createResxFile, discoverGroup, resxPathFor, type GroupInfo } from './resxGroup';

export interface FileState { culture: string; path: string; text: string; doc: ResxDoc; dirty: boolean; isNew: boolean }
export interface Row {
  name: string;
  comment: string;
  /** Non-string entry (file reference, binary, type-converted): shown read-only. */
  readOnly: boolean;
  typeLabel: string;
  values: Record<string, string | undefined>;
  /** Present in a culture file but not in the neutral file. */
  orphan: boolean;
}

const mk = (culture: string, path: string, text: string, dirty = false, isNew = false): FileState => ({ culture, path, text, doc: parseResx(text), dirty, isNew });
const order = (): InsertOrder => (getSetting<string>('resx.insertOrder') === 'file' ? 'file' : 'alphabetical');

export const isMissing = (row: Row, culture: string): boolean => !row.readOnly && !!culture && (row.values[''] ?? '') !== '' && (row.values[culture] ?? '') === '';

export function buildRows(files: readonly FileState[]): Row[] {
  const rows = new Map<string, Row>();
  for (const f of files) {
    for (const e of f.doc.entries) {
      let r = rows.get(e.name);
      if (!r) {
        r = { name: e.name, comment: '', readOnly: !e.isString, typeLabel: e.type ? e.type.split(',')[0] : e.mimetype ? 'binary' : '', values: {}, orphan: f.culture !== '' };
        rows.set(e.name, r);
      }
      if (e.isString) r.values[f.culture] = e.value;
      if (f.culture === '' || !r.comment) r.comment = f.culture === '' ? e.comment : r.comment || e.comment;
    }
  }
  return [...rows.values()];
}

export interface ResxGroupApi {
  info: GroupInfo | null;
  files: FileState[];
  cultures: string[];
  rows: Row[];
  loading: boolean;
  error: string | null;
  dirty: boolean;
  setValue(culture: string, name: string, value: string): void;
  setComment(name: string, comment: string): void;
  addRows(items: { name: string; values?: Record<string, string>; comment?: string }[]): void;
  removeRows(names: string[]): void;
  renameRow(oldName: string, newName: string): void;
  copyFromNeutral(culture: string, names: string[]): void;
  addCulture(culture: string): Promise<boolean>;
  save(): Promise<void>;
  reload(): Promise<void>;
}

/** Loads a culture group and exposes pure-text mutations; saves go through the Local-History-aware writer. */
export function useResxGroup(path: string): ResxGroupApi {
  const [info, setInfo] = useState<GroupInfo | null>(null);
  const [files, setFiles] = useState<FileState[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<FileState[]>([]);
  const infoRef = useRef<GroupInfo | null>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  ref.current = files;

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const g = await discoverGroup(path);
      const list: FileState[] = [];
      for (const c of [{ culture: '', path: g.neutral }, ...g.cultures]) {
        try { list.push(mk(c.culture, c.path, (await readFileText(c.path)).text)); } catch (e) { if (c.culture === '') throw e; }
      }
      infoRef.current = g;
      setInfo(g);
      setFiles(list);
      setError(list[0]?.doc.ok === false ? (list[0].doc.error ?? 'Invalid resx') : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => { void reload(); }, [reload]);

  const edit = useCallback((fn: (f: FileState) => string | null) => {
    setFiles((prev) => prev.map((f) => {
      const t = fn(f);
      return t === null || t === f.text ? f : mk(f.culture, f.path, t, true, f.isNew);
    }));
  }, []);

  const save = useCallback(async () => {
    const run = async (): Promise<void> => {
      const dirty = ref.current.filter((f) => f.dirty);
      if (!dirty.length) return;
      const failed: string[] = [];
      for (const f of dirty) {
        try {
          if (f.isNew) await createResxFile(f.path, f.text);
          else {
            const err = await writeFileText(f.path, f.text, 'Edit resources');
            if (err) throw new Error(err);
          }
        } catch (e) { failed.push(`${f.path}: ${e instanceof Error ? e.message : String(e)}`); }
      }
      if (failed.length) notify({ kind: 'error', title: 'Could not save resources', message: failed.join('\n') });
      const ok = new Set(dirty.map((f) => f.path).filter((p) => !failed.some((x) => x.startsWith(p))));
      setFiles((prev) => prev.map((f) => (ok.has(f.path) && f.text === dirty.find((d) => d.path === f.path)?.text ? { ...f, dirty: false, isNew: false } : f)));
      resxVersion.value++;
      const g = infoRef.current;
      if (g && ok.size && (await shouldAutoGenerate(g.neutral))) await generateDesignerFor(g.neutral, { silent: true });
    };
    saving.current = saving.current.then(run, run);
    return saving.current;
  }, []);

  const dirty = files.some((f) => f.dirty);
  useEffect(() => {
    if (!dirty || !getSetting<boolean>('resx.autoSave')) return;
    const t = setTimeout(() => void save(), 800);
    return () => clearTimeout(t);
  }, [files, dirty, save]);
  useEffect(() => () => { if (ref.current.some((f) => f.dirty)) void save(); }, [save]);

  const api = useMemo<ResxGroupApi>(() => ({
    info, files, cultures: files.map((f) => f.culture), rows: buildRows(files), loading, error, dirty,
    setValue: (culture, name, value) => edit((f) => {
      if (f.culture !== culture) return null;
      const e = f.doc.entries.find((x) => x.name === name);
      return e ? setValue(f.text, name, value) : value === '' ? null : addEntry(f.text, name, value, '', order());
    }),
    setComment: (name, comment) => edit((f) => (f.culture === '' ? setComment(f.text, name, comment) : null)),
    addRows: (items) => edit((f) => {
      let t = f.text;
      for (const it of items) {
        const v = it.values?.[f.culture];
        const exists = parseResx(t).entries.some((e) => e.name === it.name);
        if (exists) {
          if (v !== undefined) t = setValue(t, it.name, v);
          if (f.culture === '' && it.comment !== undefined) t = setComment(t, it.name, it.comment);
        } else if (f.culture === '' || (v ?? '') !== '') t = addEntry(t, it.name, v ?? '', f.culture === '' ? (it.comment ?? '') : '', order());
      }
      return t;
    }),
    removeRows: (names) => edit((f) => names.reduce((t, n) => removeEntry(t, n), f.text)),
    renameRow: (o, n) => edit((f) => renameEntry(f.text, o, n)),
    copyFromNeutral: (culture, names) => edit((f) => {
      if (f.culture !== culture) return null;
      const n = ref.current.find((x) => x.culture === '');
      let t = f.text;
      for (const name of names) {
        const v = n?.doc.entries.find((e) => e.name === name && e.isString)?.value;
        if (v === undefined) continue;
        t = parseResx(t).entries.some((e) => e.name === name) ? setValue(t, name, v) : addEntry(t, name, v, '', order());
      }
      return t;
    }),
    addCulture: async (culture) => {
      const g = infoRef.current;
      const neutral = ref.current[0];
      if (!g || !neutral || ref.current.some((f) => f.culture === culture)) return false;
      const p = resxPathFor(g, culture);
      setFiles((prev) => [...prev, mk(culture, p, cultureSkeleton(neutral.text), true, true)]);
      return true;
    },
    save, reload,
  }), [info, files, loading, error, dirty, edit, save, reload]);
  return api;
}
