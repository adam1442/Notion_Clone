import { useState, type ReactElement, type ReactNode } from 'react';
import { platform } from '@/app/services';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { showDialog } from '@/features/project/dialogs';
import { getSetting } from '@/features/settings/api';
import { dirname, join } from '@/platform/path';
import { ef, validateMigrationName, maskedLine } from './commands';
import { currentTarget, generateScript, runEf, setOption, useEf, updateDatabase, addMigration } from './service';

const row = (label: string, el: ReactElement): ReactElement => <><span>{label}</span>{el}</>;

function Shell({ title, ok, okLabel, disabled, close, onOk, children }: { title: string; ok: boolean; okLabel: string; disabled?: boolean; close(): void; onOk(): void; children: ReactNode }) {
  return <Dialog open title={title} onClose={close} width={520} buttons={[{ id: 'c', label: 'Cancel', onClick: close }, { id: 'ok', label: okLabel, primary: true, disabled: !ok || disabled, onClick: onOk }]}><div className="ef-form">{children}</div></Dialog>;
}

function AddMigration({ close }: { close(): void }) {
  const [name, setName] = useState('');
  const [dir, setDir] = useState(getSetting<string>('ef.migrationsDir') || 'Migrations');
  const [ns, setNs] = useState('');
  const err = name ? validateMigrationName(name) : null;
  const t = currentTarget();
  const preview = t && name && !err ? maskedLine('dotnet', ['ef'], ef.add(t, name, { outputDir: dir || undefined, namespace: ns || undefined })) : '';
  return (
    <Shell title="Add Migration" ok={!!name && !err} okLabel="Add" close={close} onOk={() => { close(); void addMigration(name, { outputDir: dir || undefined, namespace: ns || undefined }); }}>
      {row('Name', <Input value={name} invalid={!!err} onChange={(e) => setName(e.target.value)} placeholder="AddCustomerTable" autoFocus />)}
      {err && <span className="ef-err">{err}</span>}
      {row('Output directory', <Input value={dir} onChange={(e) => setDir(e.target.value)} />)}
      {row('Namespace', <Input value={ns} onChange={(e) => setNs(e.target.value)} placeholder="(default)" />)}
      {preview && <pre className="ef-cmd">{preview}</pre>}
    </Shell>
  );
}

function UpdateDb({ close }: { close(): void }) {
  const migs = useEf((s) => s.migrations);
  const conn = useEf((s) => s.connection);
  const [target, setTarget] = useState('');
  return (
    <Shell title="Update Database" ok okLabel="Update" close={close} onOk={() => { close(); void updateDatabase(target || undefined); }}>
      {row('Target', <Select value={target} onChange={setTarget} options={[{ value: '', label: 'Latest (all pending migrations)' }, ...migs.map((m) => ({ value: m.id, label: m.name })), { value: '0', label: '0 — revert all migrations' }]} />)}
      {row('Connection', <Input type="password" value={conn} onChange={(e) => setOption({ connection: e.target.value })} placeholder="(use the configured connection)" autoComplete="off" />)}
      <small className="full">The connection string override is kept in memory for this session only. It is never saved or logged.</small>
    </Shell>
  );
}

function Script({ close }: { close(): void }) {
  const migs = useEf((s) => s.migrations);
  const proj = useEf((s) => s.project);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [idem, setIdem] = useState(true);
  const [noTx, setNoTx] = useState(false);
  const [out, setOut] = useState(proj ? join(dirname(proj), 'script.sql') : '');
  const pick = async (): Promise<void> => { const p = await platform().dialog.saveAs({ defaultPath: out || 'script.sql' }); if (p) setOut(p); };
  const opts = [{ value: '', label: '(beginning)' }, ...migs.map((m) => ({ value: m.id, label: m.name }))];
  return (
    <Shell title="Generate SQL Script" ok okLabel="Generate" disabled={idem && !!from} close={close} onOk={() => { close(); void generateScript({ from: from || undefined, to: to || undefined, idempotent: idem, noTransactions: noTx, output: out || undefined }); }}>
      {row('From', <Select value={from} onChange={setFrom} options={opts} />)}
      {row('To', <Select value={to} onChange={setTo} options={[{ value: '', label: '(latest)' }, ...opts.slice(1)]} />)}
      <div className="full"><Checkbox checked={idem} onChange={setIdem} label="Idempotent (safe to run on any database version)" /></div>
      <div className="full"><Checkbox checked={noTx} onChange={setNoTx} label="No transactions" /></div>
      {idem && from && <span className="ef-err full">“Idempotent” cannot be combined with a From migration; clear From or turn idempotent off.</span>}
      {row('Output file', <div style={{ display: 'flex', gap: 4 }}><Input style={{ flex: 1 }} value={out} onChange={(e) => setOut(e.target.value)} /><Button onClick={() => void pick()}>…</Button></div>)}
    </Shell>
  );
}

const PROVIDERS = ['Microsoft.EntityFrameworkCore.SqlServer', 'Microsoft.EntityFrameworkCore.Sqlite', 'Npgsql.EntityFrameworkCore.PostgreSQL', 'Pomelo.EntityFrameworkCore.MySql'];
export const EF_PROVIDERS = PROVIDERS;

function Scaffold({ close }: { close(): void }) {
  const [provider, setProvider] = useState(PROVIDERS[1]);
  const [conn, setConn] = useState('');
  const [tables, setTables] = useState('');
  const [dir, setDir] = useState('Models');
  const [ctx, setCtx] = useState('');
  const [da, setDa] = useState(false);
  const [np, setNp] = useState(false);
  const [noOn, setNoOn] = useState(true);
  const [force, setForce] = useState(false);
  return (
    <Shell title="Scaffold DbContext (reverse engineer)" ok={!!conn.trim()} okLabel="Scaffold" close={close} onOk={() => {
      const t = currentTarget(); if (!t) return; close();
      void runEf(ef.scaffold({ ...t, context: undefined }, { connection: conn, provider, tables: tables.split(/[\s,;]+/).filter(Boolean), outputDir: dir || undefined, contextName: ctx || undefined, dataAnnotations: da, noPluralize: np, noOnConfiguring: noOn, force }), { snapshotDir: dir });
    }}>
      {row('Provider', <Select value={provider} onChange={setProvider} options={PROVIDERS.map((p) => ({ value: p, label: p }))} />)}
      {row('Connection', <Input type="password" value={conn} onChange={(e) => setConn(e.target.value)} placeholder="Data Source=app.db" autoComplete="off" />)}
      {row('Tables', <Input value={tables} onChange={(e) => setTables(e.target.value)} placeholder="(all) or Customers, Orders" />)}
      {row('Output directory', <Input value={dir} onChange={(e) => setDir(e.target.value)} />)}
      {row('Context name', <Input value={ctx} onChange={(e) => setCtx(e.target.value)} placeholder="(derived from the database)" />)}
      <div className="full"><Checkbox checked={da} onChange={setDa} label="Use data annotations" /></div>
      <div className="full"><Checkbox checked={np} onChange={setNp} label="Do not pluralize names" /></div>
      <div className="full"><Checkbox checked={noOn} onChange={setNoOn} label="Do not generate OnConfiguring (keeps the connection string out of source)" /></div>
      <div className="full"><Checkbox checked={force} onChange={setForce} label="Overwrite existing files" /></div>
      <small className="full">The provider package must be referenced by the DbContext project. The connection string is not stored and is hidden in the log.</small>
    </Shell>
  );
}

export const showAddMigrationDialog = (): Promise<void> => showDialog<void>((c) => <AddMigration close={() => c()} />).then(() => undefined);
export const showUpdateDialog = (): Promise<void> => showDialog<void>((c) => <UpdateDb close={() => c()} />).then(() => undefined);
export const showScriptDialog = (): Promise<void> => showDialog<void>((c) => <Script close={() => c()} />).then(() => undefined);
export const showScaffoldDialog = (): Promise<void> => showDialog<void>((c) => <Scaffold close={() => c()} />).then(() => undefined);
