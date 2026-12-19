import { useMemo, useState } from 'react';
import { showDialog } from '@/features/project/dialogs';
import { Checkbox } from '@/ui/Checkbox';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { getSetting } from '@/features/settings/api';
import { isCultureName } from './keys';

export function confirmBox(title: string, message: string, ok = 'OK'): Promise<boolean> {
  return showDialog<boolean>((close) => (
    <Dialog open title={title} width={460} onClose={() => close(false)} buttons={[{ id: 'no', label: 'Cancel', onClick: () => close(false) }, { id: 'ok', label: ok, primary: true, onClick: () => close(true) }]}>
      <p className="rx-dlg-text">{message}</p>
    </Dialog>
  )).then((v) => !!v);
}

export function pickCulture(existing: readonly string[]): Promise<string | undefined> {
  const defaults = getSetting<string>('resx.defaultCultures').split(',').map((s) => s.trim()).filter(Boolean);
  const common = ['fa', 'en', 'en-US', 'en-GB', 'ar', 'de', 'fr', 'es', 'ru', 'tr', 'zh-CN', 'ja'];
  const list = [...new Set([...defaults, ...common])].filter((c) => !existing.includes(c));
  return showDialog<string>((close) => <CultureBody list={list} close={close} />);
}

function CultureBody({ list, close }: { list: string[]; close(v?: string): void }) {
  const [v, setV] = useState(list[0] ?? '');
  const valid = isCultureName(v);
  return (
    <Dialog open title="Add culture" width={380} onClose={() => close()} buttons={[{ id: 'c', label: 'Cancel', onClick: () => close() }, { id: 'ok', label: 'Add', primary: true, disabled: !valid, onClick: () => close(v) }]}>
      <div className="rx-dlg-col">
        <Select value={list.includes(v) ? v : ''} options={[{ value: '', label: '(custom)' }, ...list.map((c) => ({ value: c, label: c }))]} onChange={(x) => x && setV(x)} aria-label="Culture" />
        <Input value={v} invalid={!valid} onChange={(e) => setV(e.target.value.trim())} placeholder="fa, en-US …" aria-label="Culture name" />
        <p className="rx-dlg-text">Creates <code>Name.{v || 'xx'}.resx</code> with the same resource header as the neutral file.</p>
      </div>
    </Dialog>
  );
}

export function promptKey(o: { title: string; label: string; initial: string; taken: ReadonlySet<string>; ok?: string }): Promise<string | undefined> {
  return showDialog<string>((close) => <KeyBody o={o} close={close} />);
}

function KeyBody({ o, close }: { o: { title: string; label: string; initial: string; taken: ReadonlySet<string>; ok?: string }; close(v?: string): void }) {
  const [v, setV] = useState(o.initial);
  const err = !v.trim() ? 'Enter a key' : o.taken.has(v) && v !== o.initial ? 'Key already exists' : null;
  return (
    <Dialog open title={o.title} width={400} onClose={() => close()} buttons={[{ id: 'c', label: 'Cancel', onClick: () => close() }, { id: 'ok', label: o.ok ?? 'OK', primary: true, disabled: !!err, onClick: () => close(v.trim()) }]}>
      <div className="rx-dlg-col"><label className="rx-dlg-text">{o.label}</label><Input value={v} invalid={!!err} onChange={(e) => setV(e.target.value)} aria-label={o.label} />{err && <span className="rx-err">{err}</span>}</div>
    </Dialog>
  );
}

export interface RefHit { file: string; line: number; before: string; after: string }

/** Rename preview: lists every text replacement in code & XAML; the user confirms before anything is written. */
export function previewRename(o: { oldKey: string; newKey: string; hits: RefHit[] }): Promise<'update' | 'key' | undefined> {
  return showDialog<'update' | 'key'>((close) => <PreviewBody o={o} close={close} />);
}

function PreviewBody({ o, close }: { o: { oldKey: string; newKey: string; hits: RefHit[] }; close(v?: 'update' | 'key'): void }) {
  const [on, setOn] = useState(true);
  const shown = useMemo(() => o.hits.slice(0, 300), [o.hits]);
  return (
    <Dialog open title={`Rename “${o.oldKey}” → “${o.newKey}”`} width={720} onClose={() => close()} buttons={[{ id: 'c', label: 'Cancel', onClick: () => close() }, { id: 'ok', label: on && o.hits.length ? `Rename and update ${o.hits.length} usage(s)` : 'Rename key only', primary: true, onClick: () => close(on && o.hits.length ? 'update' : 'key') }]}>
      <p className="rx-dlg-text">{o.hits.length ? `${o.hits.length} reference(s) found by text search (best-effort: dynamic keys are not detected).` : 'No code or XAML references found.'}</p>
      {o.hits.length > 0 && <Checkbox checked={on} onChange={setOn} label="Update references in code and XAML" />}
      <div className="rx-preview">
        {shown.map((h, i) => (
          <div key={i} className="rx-prev-row"><div className="rx-prev-file">{h.file.split('/').slice(-2).join('/')}:{h.line}</div><div className="rx-prev-old" dir="auto">{h.before}</div><div className="rx-prev-new" dir="auto">{h.after}</div></div>
        ))}
        {o.hits.length > shown.length && <div className="rx-dlg-text">… and {o.hits.length - shown.length} more</div>}
      </div>
    </Dialog>
  );
}
