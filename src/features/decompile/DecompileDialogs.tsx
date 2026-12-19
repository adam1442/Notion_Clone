import { useEffect, useMemo, useState } from 'react';
import { platform } from '@/app/services';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';
import { Button } from '@/ui/Button';
import { notify } from '@/state/notifications.store';
import { getSetting } from '@/features/settings/api';
import { basename } from '@/platform/path';
import { showDialog } from '../project/dialogs';
import { cancelIlspy, decompileType, describeFailure, exportProject, installIlspy, listTypes, type ListedType } from './ilspy';
import { putCached, readCached } from './cache';
import { openVirtualDoc } from './virtualDocs';
import './decompile.css';
import { Dropdown } from '@/ui/Select';

const MB = 1024 * 1024;

/** Decompiles one type (cache first) and opens it in a read-only tab. */
export async function openDecompiledType(dll: string, typeName: string, onStatus?: (s: string) => void): Promise<boolean> {
  let hit = await readCached(dll, typeName).catch(() => null);
  if (!hit) {
    onStatus?.(`Decompiling ${typeName}…`);
    const r = await decompileType(dll, typeName);
    if (!r.text) { notify({ kind: 'warning', title: `Cannot decompile ${typeName}`, message: r.error ?? 'The type was not found in the assembly.' }); return false; }
    hit = { path: await putCached(dll, typeName, r.text), text: r.text };
  }
  await openVirtualDoc({ path: hit.path, title: `${typeName.split('.').pop()} [decompiled]`, origin: 'ilspy', assembly: dll, typeName }, { text: hit.text, member: undefined });
  return true;
}

interface BodyProps { dlls?: string[]; initialDll?: string; mode: 'type' | 'assembly'; close(): void }

function DecompileBody({ dlls = [], initialDll, mode, close }: BodyProps) {
  const [dll, setDll] = useState(initialDll ?? dlls[0] ?? '');
  const [types, setTypes] = useState<ListedType[]>([]);
  const [filter, setFilter] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [sizeMb, setSizeMb] = useState(0);
  const [allowBig, setAllowBig] = useState(false);

  useEffect(() => {
    setTypes([]); setStatus(''); setAllowBig(false);
    if (!dll) return;
    void platform().fs.stat(dll).then((s) => setSizeMb((s?.size ?? 0) / MB));
  }, [dll]);
  const big = sizeMb > getSetting<number>('decompile.confirmAssemblyMb') && !allowBig;
  useEffect(() => {
    if (!dll || big) return;
    let live = true;
    setBusy(true); setStatus('Listing types…');
    void listTypes(dll).then((r) => { if (!live) return; setTypes(r.types); setStatus(r.error ?? `${r.types.length} types`); }).catch((e: unknown) => live && setStatus(e instanceof Error ? e.message : String(e))).finally(() => live && setBusy(false));
    return () => { live = false; };
  }, [dll, big]);

  const shown = useMemo(() => { const q = filter.trim().toLowerCase(); return (q ? types.filter((t) => t.name.toLowerCase().includes(q)) : types).slice(0, 400); }, [types, filter]);
  const browse = async (): Promise<void> => { const p = await platform().dialog.pickFile({ title: 'Select assembly', filters: [{ name: '.NET assemblies', extensions: ['dll', 'exe'] }] }); if (p) setDll(p); };
  const open = async (name: string): Promise<void> => { setBusy(true); const ok = await openDecompiledType(dll, name, setStatus); setBusy(false); if (ok) close(); };
  const exportAll = async (): Promise<void> => {
    const dir = await platform().dialog.pickFolder({ title: 'Export decompiled project to…' });
    if (!dir) return;
    setBusy(true); setStatus('Exporting project (this can take a while)…');
    const r = await exportProject(dll, `${dir}/${basename(dll).replace(/\.(dll|exe)$/i, '')}.decompiled`);
    setBusy(false); setStatus(r.message);
    notify({ kind: r.ok ? 'success' : 'error', title: r.ok ? 'Assembly decompiled' : 'Decompile failed', message: r.message });
  };

  return (
    <Dialog open title={mode === 'type' ? 'Decompile Type' : 'Decompile Assembly'} width={620} onClose={() => { void cancelIlspy(); close(); }}
      buttons={[
        ...(mode === 'assembly' ? [{ id: 'export', label: 'Export as Project…', disabled: !dll || busy || big, onClick: () => void exportAll() }] : []),
        { id: 'open', label: 'Decompile', primary: true, disabled: busy || !shown.length, onClick: () => void open(shown[0].name) },
        { id: 'cancel', label: busy ? 'Cancel' : 'Close', onClick: () => { void cancelIlspy(); close(); } },
      ]}>
      <div className="kk-dc">
        <div className="kk-dc-row">
          {dlls.length > 1 ? (
            <Dropdown className="kk-dc-select" value={dll} onChange={(e) => setDll(e.target.value)}>{dlls.map((d) => <option key={d} value={d}>{basename(d)}</option>)}</Dropdown>
          ) : <Input readOnly value={dll} placeholder="No assembly selected" dir="ltr" />}
          <Button onClick={() => void browse()}>Browse…</Button>
        </div>
        {big && <div className="kk-dc-warn">This assembly is {sizeMb.toFixed(1)} MB. Listing its types may be slow and memory-hungry. <Button onClick={() => setAllowBig(true)}>Continue anyway</Button></div>}
        <Input autoFocus placeholder="Filter types (Namespace.Type)…" value={filter} onChange={(e) => setFilter(e.target.value)} dir="ltr"
          onKeyDown={(e) => { if (e.key === 'Enter' && shown[0] && !busy) { e.preventDefault(); e.stopPropagation(); void open(shown[0].name); } }} />
        <div className="kk-dc-list" role="listbox" aria-label="Types">
          {shown.map((t) => <button key={t.name} className="kk-dc-item" role="option" aria-selected={false} onClick={() => void open(t.name)} title={t.name}><em>{t.kind}</em>{t.name}</button>)}
          {!shown.length && <div className="kk-dc-empty">{busy ? 'Working…' : dll ? 'No types' : 'Pick an assembly'}</div>}
        </div>
        <div className="kk-dc-status">{status}{types.length > shown.length && filter === '' ? ' — showing the first 400, type to filter' : ''}</div>
      </div>
    </Dialog>
  );
}

export const showDecompileDialog = (o: { mode: 'type' | 'assembly'; dlls?: string[]; initialDll?: string }): Promise<void | undefined> =>
  showDialog<void>((close) => <DecompileBody {...o} close={() => close()} />);

function InstallBody({ mode, close }: { mode: 'install' | 'update'; close(): void }) {
  const [lines, setLines] = useState<string[]>([]);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  useEffect(() => {
    let live = true;
    void installIlspy(mode, (l) => live && setLines((x) => [...x.slice(-200), l])).then((r) => live && setResult(r));
    return () => { live = false; };
  }, [mode]);
  return (
    <Dialog open title={mode === 'install' ? 'Install ILSpy command-line tool' : 'Update ILSpy command-line tool'} width={560} onClose={close}
      buttons={[{ id: 'close', label: result ? 'Close' : 'Hide', primary: !!result, onClick: close }]}>
      <div className="kk-dc">
        <div className="kk-dc-status">{result ? result.message : 'Running dotnet tool … (needs the .NET SDK and network access)'}</div>
        <pre className="kk-dc-log" dir="ltr">{lines.join('\n')}</pre>
      </div>
    </Dialog>
  );
}
export const showInstallDialog = (mode: 'install' | 'update'): Promise<void | undefined> => showDialog<void>((close) => <InstallBody mode={mode} close={() => close()} />);

export { describeFailure };
