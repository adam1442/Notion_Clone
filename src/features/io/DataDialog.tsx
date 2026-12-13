import { recordsToFiles } from '@/core/versions/service';
import { AlertTriangle, Download, FileUp, FolderUp, HardDriveDownload, History, Save } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ColumnGuess } from '@/core/io/csv';
import { IMPORTABLE_TYPES, distinctValues } from '@/core/io/csv';
import type { Issue } from '@/core/io/bundle';
import type { ReportItem } from '@/core/io/importer';
import type { PropType } from '@/core/model/database';
import { backupRepo, MANUAL_SLOT, PRE_RESTORE_SLOT, type BackupSummary } from '@/core/repo/backupRepo';
import { bundleRepo } from '@/core/repo/bundleRepo';
import type { MessageKey } from '@/i18n';
import { useFormat, useT } from '@/i18n/useT';
import { useUiStore } from '@/store/uiStore';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Skeleton } from '@/ui/Skeleton';
import { ConfirmDialog } from '@/features/database/ConfirmDialog';
import { persistBundle } from './applyBundle';
import {
  autosaveStatus,
  chooseAutosaveFolder,
  isAutosaveSupported,
  reconnectAutosave,
  stopAutosave,
  type AutosaveStatus,
} from './autosave';
import { exportWorkspaceJson, exportWorkspaceMarkdown } from './exporters';
import { commitImport, prepareImport, previewMerge, type ConflictMode, type Prepared } from './importFlow';
import styles from './DataDialog.module.css';

type Phase = 'idle' | 'reading' | 'review' | 'importing' | 'done';

interface Outcome {
  pages: number;
  databases: number;
  openId: string | null;
  report: ReportItem[];
}

function ReportList({ items }: { items: readonly ReportItem[] }) {
  const t = useT();
  return (
    <section aria-labelledby="report-title" className={styles['report']}>
      <h3 id="report-title" className={styles['h3']}>
        {t('data.report.title')}
      </h3>
      {items.length === 0 ? (
        <p className={styles['muted']}>{t('data.report.empty')}</p>
      ) : (
        <>
          <p className={styles['muted']}>{t('data.report.intro')}</p>
          <ul className={styles['reportList']}>
            {items.slice(0, 50).map((item, i) => (
              <li key={`${item.code}-${item.detail}-${i}`}>
                {t(`data.report.${item.code}` as MessageKey, { detail: item.detail })}
              </li>
            ))}
          </ul>
          {items.length > 50 ? <p className={styles['muted']}>{t('data.report.more', { count: items.length - 50 })}</p> : null}
        </>
      )}
    </section>
  );
}

function CsvColumns({
  prepared,
  columns,
  onChange,
}: {
  prepared: Extract<Prepared, { kind: 'csv' }>;
  columns: ColumnGuess[];
  onChange: (next: ColumnGuess[]) => void;
}) {
  const t = useT();
  const fmt = useFormat();
  const baseId = useId();
  const setType = (index: number, type: PropType): void =>
    onChange(
      columns.map((column, i) => {
        if (i === index) {
          const options =
            type === 'select' || type === 'multiSelect'
              ? distinctValues(prepared.preview.rows, i, type === 'multiSelect')
              : [];
          return { ...column, type, options };
        }
        // Exactly one title column: choosing a new one demotes the previous one.
        return type === 'title' && column.type === 'title' ? { ...column, type: 'text' } : column;
      }),
    );
  return (
    <div className={styles['csv']}>
      <h3 className={styles['h3']}>{t('data.csv.title')}</h3>
      <p className={styles['muted']}>
        {t('data.csv.hint')} {t('data.csv.rows', { count: fmt.number(prepared.preview.rows.length) })}
      </p>
      <ul className={styles['columns']}>
        {columns.map((column, index) => {
          const sample = prepared.preview.rows
            .slice(0, 3)
            .map((r) => r[index] ?? '')
            .filter((v) => v !== '')
            .join(' · ');
          return (
            <li key={index} className={styles['column']}>
              <label htmlFor={`${baseId}-${index}`} className={styles['columnName']}>
                {column.name || index + 1}
              </label>
              <select
                id={`${baseId}-${index}`}
                className={styles['select']}
                value={column.type}
                onChange={(e: ChangeEvent<HTMLSelectElement>) => setType(index, e.target.value as PropType)}
              >
                {IMPORTABLE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`data.type.${type as 'title'}` as MessageKey)}
                  </option>
                ))}
              </select>
              {sample ? (
                <span className={styles['sample']} dir="auto">
                  {t('data.csv.sample', { sample })}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ImportSection() {
  const t = useT();
  const navigate = useNavigate();
  const filesRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [mode, setMode] = useState<ConflictMode>('duplicate');
  const [mergeStats, setMergeStats] = useState<{ added: number; updated: number; skipped: number } | null>(null);
  const [columns, setColumns] = useState<ColumnGuess[]>([]);
  const [csvName, setCsvName] = useState('');
  const [failed, setFailed] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const modeId = useId();

  const reset = (): void => {
    setPhase('idle');
    setPrepared(null);
    setFailed(false);
    setOutcome(null);
    setMergeStats(null);
  };

  const onPick = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    setPhase('reading');
    setFailed(false);
    try {
      const next = await prepareImport(files);
      setPrepared(next);
      if (next.kind === 'csv') {
        setColumns(next.preview.columns);
        setCsvName(next.name);
      }
      if (next.kind === 'daftar') setMergeStats(await previewMerge(next.bundle));
      setPhase('review');
    } catch {
      setPrepared({ kind: 'empty' });
      setPhase('review');
    }
  };

  const run = async (): Promise<void> => {
    if (!prepared) return;
    setPhase('importing');
    try {
      const done = await commitImport(prepared, mode, columns, csvName);
      setOutcome({
        ...done,
        report: prepared.kind === 'files' ? prepared.result.report : [],
      });
      setPhase('done');
    } catch {
      // The transaction rolled back: the workspace is exactly as before.
      setFailed(true);
      setPhase('review');
    }
  };

  const importable = prepared && (prepared.kind === 'daftar' || prepared.kind === 'files' || prepared.kind === 'csv');
  const counts =
    prepared?.kind === 'daftar'
      ? prepared.bundle
      : prepared?.kind === 'files'
        ? prepared.result.bundle
        : null;

  return (
    <section aria-labelledby="data-import-title" className={styles['section']}>
      <h3 id="data-import-title" className={styles['h3']}>
        {t('data.import.heading')}
      </h3>
      <input ref={filesRef} type="file" hidden multiple accept=".json,.md,.markdown,.csv,.zip,.png,.jpg,.jpeg,.gif,.webp" onChange={(e) => void onPick(e)} />
      <input ref={folderRef} type="file" hidden multiple onChange={(e) => void onPick(e)} {...{ webkitdirectory: '' }} />

      {phase === 'idle' || phase === 'reading' ? (
        <>
          <p className={styles['muted']}>{t('data.import.hint')}</p>
          <div className={styles['row']}>
            <Button onClick={() => filesRef.current?.click()} disabled={phase === 'reading'}>
              <FileUp size={15} aria-hidden="true" />
              {t('data.import.files')}
            </Button>
            <Button onClick={() => folderRef.current?.click()} disabled={phase === 'reading'}>
              <FolderUp size={15} aria-hidden="true" />
              {t('data.import.folder')}
            </Button>
          </div>
          {phase === 'reading' ? (
            <div role="status" aria-label={t('data.import.reading')}>
              <Skeleton height={14} width="60%" />
            </div>
          ) : null}
        </>
      ) : null}

      {phase === 'review' && prepared ? (
        <div className={styles['review']}>
          <h4 className={styles['h4']}>{t('data.import.review')}</h4>
          {prepared.kind === 'invalid' ? (
            <ul className={styles['issues']} role="alert">
              {prepared.issues.map((issue: Issue, i) => (
                <li key={i}>{t(`data.issue.${issue.code}` as MessageKey, { detail: issue.detail })}</li>
              ))}
            </ul>
          ) : null}
          {prepared.kind === 'empty' ? <p role="alert">{t('data.import.nothing')}</p> : null}
          {failed ? (
            <p role="alert" className={styles['danger']}>
              <AlertTriangle size={14} aria-hidden="true" /> {t('data.import.failed')}
            </p>
          ) : null}
          {importable ? (
            <>
              <p>
                <strong>{t(`data.import.source.${prepared.kind === 'files' ? prepared.result.source : prepared.kind}` as MessageKey)}</strong>
                {counts
                  ? ` — ${t('data.import.counts', {
                      pages: counts.pages.filter((p) => p.kind === 'page').length,
                      databases: counts.databases.length,
                      images: counts.assets.length,
                    })}`
                  : null}
              </p>
              {prepared.kind === 'csv' ? (
                <>
                  <label className={styles['field']}>
                    {t('data.csv.name')}
                    <input className={styles['input']} value={csvName} onChange={(e) => setCsvName(e.target.value)} dir="auto" />
                  </label>
                  <CsvColumns prepared={prepared} columns={columns} onChange={setColumns} />
                </>
              ) : null}
              {prepared.kind === 'daftar' ? (
                <fieldset className={styles['modes']}>
                  <legend>{t('data.mode.label')}</legend>
                  {(['duplicate', 'merge'] as const).map((value) => (
                    <label key={value} className={styles['mode']}>
                      <input type="radio" name={modeId} checked={mode === value} onChange={() => setMode(value)} />
                      <span>
                        {t(`data.mode.${value}`)}
                        <span className={styles['hint']}>{t(`data.mode.${value}Hint`)}</span>
                      </span>
                    </label>
                  ))}
                  {mode === 'merge' && mergeStats ? (
                    <p className={styles['muted']}>{t('data.merge.stats', mergeStats)}</p>
                  ) : null}
                </fieldset>
              ) : null}
              {prepared.kind === 'files' ? <ReportList items={prepared.result.report} /> : null}
            </>
          ) : null}
          <div className={styles['row']}>
            {importable ? (
              <Button variant="primary" onClick={() => void run()}>
                {t('data.import.confirm')}
              </Button>
            ) : null}
            <Button onClick={reset}>{importable ? t('data.import.cancel') : t('data.import.back')}</Button>
          </div>
        </div>
      ) : null}

      {phase === 'importing' ? (
        <div role="status" className={styles['progress']}>
          <progress aria-label={t('data.import.progress')} className={styles['bar']} />
          <span>{t('data.import.progress')}</span>
        </div>
      ) : null}

      {phase === 'done' && outcome ? (
        <div className={styles['review']}>
          <p role="status">{t('data.import.done', { pages: outcome.pages, databases: outcome.databases })}</p>
          <ReportList items={outcome.report} />
          <div className={styles['row']}>
            {outcome.openId ? (
              <Button
                variant="primary"
                onClick={() => {
                  useUiStore.getState().setDataOpen(false);
                  navigate(`/p/${outcome.openId}`);
                }}
              >
                {t('data.import.open')}
              </Button>
            ) : null}
            <Button onClick={reset}>{t('data.import.back')}</Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function BackupSection() {
  const t = useT();
  const fmt = useFormat();
  const [list, setList] = useState<BackupSummary[] | null>(null);
  const [restoring, setRestoring] = useState<BackupSummary | null>(null);
  const toast = useUiStore((s) => s.pushToast);

  const refresh = useCallback(async (): Promise<void> => {
    setList(await backupRepo.list().catch(() => []));
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const label = (b: BackupSummary): string =>
    b.id === MANUAL_SLOT
      ? t('data.backup.kind.manual')
      : b.id === PRE_RESTORE_SLOT
        ? t('data.backup.kind.preRestore')
        : fmt.dateTime(b.createdAt);

  const restore = async (b: BackupSummary): Promise<void> => {
    try {
      const record = await backupRepo.get(b.id);
      if (!record) throw new Error('missing');
      // A safety copy first, so a restore can itself be undone.
      await backupRepo.create(PRE_RESTORE_SLOT, Date.now());
      const keepAssets = record.assetsIncluded ? [] : (await bundleRepo.readAll()).assets;
      const history = await recordsToFiles(record.snapshots ?? []);
      await persistBundle(
        {
          pages: record.pages,
          databases: record.databases,
          assets: [...record.assets, ...keepAssets],
          ...(history.length > 0 ? { snapshots: history } : {}),
        },
        true,
      );
      toast({ key: 'data.backup.restored', tone: 'success' });
      await refresh();
    } catch {
      toast({ key: 'data.backup.failed', tone: 'danger' });
    }
  };

  return (
    <section aria-labelledby="data-backup-title" className={styles['section']}>
      <h3 id="data-backup-title" className={styles['h3']}>
        {t('data.backup.heading')}
      </h3>
      <p className={styles['muted']}>{t('data.backup.hint')}</p>
      <div className={styles['row']}>
        <Button
          onClick={() => {
            void backupRepo
              .create(MANUAL_SLOT, Date.now())
              .then(() => {
                toast({ key: 'data.backup.created', tone: 'success' });
                return refresh();
              })
              .catch(() => toast({ key: 'toast.persistFailed', tone: 'danger' }));
          }}
        >
          <Save size={15} aria-hidden="true" />
          {t('data.backup.now')}
        </Button>
      </div>
      {list === null ? (
        <Skeleton height={32} />
      ) : list.length === 0 ? (
        <p className={styles['muted']}>{t('data.backup.empty')}</p>
      ) : (
        <ul className={styles['backups']}>
          {list.map((b) => (
            <li key={b.id} className={styles['backup']}>
              <History size={14} aria-hidden="true" />
              <span className={styles['backupText']}>
                {t('data.backup.row', { date: label(b), pages: fmt.number(b.pageCount) })}
                {b.assetsIncluded ? '' : ` · ${t('data.backup.noImages')}`}
              </span>
              <Button size="sm" onClick={() => setRestoring(b)}>
                {t('data.backup.restore')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={restoring !== null}
        onCancel={() => setRestoring(null)}
        title={t('data.backup.restoreTitle')}
        body={t('data.backup.restoreBody')}
        confirmLabel={t('data.backup.restore')}
        onConfirm={() => {
          const target = restoring;
          setRestoring(null);
          if (target) void restore(target);
        }}
      />
    </section>
  );
}

function AutosaveSection() {
  const t = useT();
  const toast = useUiStore((s) => s.pushToast);
  const [status, setStatus] = useState<AutosaveStatus | null>(null);
  const refresh = useCallback(async (): Promise<void> => setStatus(await autosaveStatus()), []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const supported = isAutosaveSupported();
  return (
    <section aria-labelledby="data-auto-title" className={styles['section']}>
      <h3 id="data-auto-title" className={styles['h3']}>
        {t('data.auto.heading')}
      </h3>
      {!supported ? (
        <p className={styles['muted']}>{t('data.auto.unsupported')}</p>
      ) : (
        <>
          <p className={styles['muted']}>
            {status?.folder ? t('data.auto.active', { name: status.folder }) : t('data.auto.hint')}
          </p>
          <div className={styles['row']}>
            {status?.folder && !status.granted ? (
              <Button
                onClick={() =>
                  void reconnectAutosave().then((ok) => {
                    if (ok) toast({ key: 'data.auto.saved', tone: 'success' });
                    return refresh();
                  })
                }
              >
                {t('data.auto.reconnect')}
              </Button>
            ) : null}
            <Button
              onClick={() =>
                void chooseAutosaveFolder().then((ok) => {
                  if (ok) toast({ key: 'data.auto.saved', tone: 'success' });
                  return refresh();
                })
              }
            >
              <HardDriveDownload size={15} aria-hidden="true" />
              {t('data.auto.choose')}
            </Button>
            {status?.folder ? (
              <Button variant="ghost" onClick={() => void stopAutosave().then(refresh)}>
                {t('data.auto.stop')}
              </Button>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}

export default function DataDialog() {
  const t = useT();
  const open = useUiStore((s) => s.dataOpen);
  const setOpen = useUiStore((s) => s.setDataOpen);
  const [busy, setBusy] = useState<'json' | 'md' | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Content title={t('data.title')} description={t('data.description')} closeLabel={t('common.close')} size="lg">
        <section aria-labelledby="data-export-title" className={styles['section']}>
          <h3 id="data-export-title" className={styles['h3']}>
            {t('data.export.heading')}
          </h3>
          <div className={styles['exports']}>
            <div>
              <Button
                disabled={busy !== null}
                onClick={() => {
                  setBusy('json');
                  void exportWorkspaceJson().finally(() => setBusy(null));
                }}
              >
                <Download size={15} aria-hidden="true" />
                {t('data.export.json')}
              </Button>
              <p className={styles['hint']}>{t('data.export.jsonHint')}</p>
            </div>
            <div>
              <Button
                disabled={busy !== null}
                onClick={() => {
                  setBusy('md');
                  void exportWorkspaceMarkdown().finally(() => setBusy(null));
                }}
              >
                <Download size={15} aria-hidden="true" />
                {t('data.export.md')}
              </Button>
              <p className={styles['hint']}>{t('data.export.mdHint')}</p>
            </div>
          </div>
          {busy ? (
            <p role="status" className={styles['muted']}>
              {t('data.exporting')}
            </p>
          ) : null}
        </section>
        <ImportSection />
        <BackupSection />
        <AutosaveSection />
      </Dialog.Content>
    </Dialog.Root>
  );
}
