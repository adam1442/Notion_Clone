import { EditorContent, useEditor } from '@tiptap/react';
import { Minus, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatDateTime } from '@/core/lib/date';
import type { Page } from '@/core/model/types';
import { diffDocs, diffStats, type BlockDiffEntry, type DiffStatus } from '@/core/versions/diff';
import type { SnapshotMeta } from '@/core/versions/types';
import { applyPageContent } from '@/features/editor/liveEditors';
import { buildExtensions } from '@/features/editor/extensions';
import '@/features/editor/editor.css';
import '@/features/editor/blocks.css';
import '@/features/editor/tones.css';
import type { MessageKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { snapshotService } from './service';
import styles from '@/features/workflow/workflow.module.css';

const NOOP_HOOKS = { openBlockMenu: () => undefined, focusToolbar: () => undefined, openLink: () => undefined, openShortcuts: () => undefined };

/** Read-only rendering of a stored version with the real editor schema, so every block type previews faithfully. */
function VersionPreview({ content, pageId }: { content: unknown; pageId: string }) {
  const extensions = useMemo(() => buildExtensions({ getPageId: () => pageId, hooks: NOOP_HOOKS }), [pageId]);
  const editor = useEditor(
    { extensions, content: content as never, editable: false, editorProps: { attributes: { class: 'dc-prose' } } },
    [content],
  );
  return (
    <div className="dc-editor" data-readonly>
      <EditorContent editor={editor} className="dc-editor-content" />
    </div>
  );
}

const STATUS: Record<Exclude<DiffStatus, 'same'>, { key: MessageKey; Icon: typeof Plus }> = {
  added: { key: 'history.status.added', Icon: Plus },
  removed: { key: 'history.status.removed', Icon: Minus },
  changed: { key: 'history.status.changed', Icon: Pencil },
};

function DiffList({ entries, showSame }: { entries: BlockDiffEntry[]; showSame: boolean }) {
  const t = useT();
  const shown = entries.filter((e) => showSame || e.status !== 'same');
  return (
    <ul className={styles['diff']}>
      {shown.map((entry, i) => {
        const text = (b: BlockDiffEntry['before']): string => (b && b.text.trim() ? b.text : t('history.emptyBlock'));
        return (
          <li key={i} className={styles['diffItem']} data-status={entry.status}>
            {entry.status === 'same' ? (
              <span className={styles['badge']}>{t('history.status.same')}</span>
            ) : (
              <span className={styles['badge']}>
                {(() => {
                  const { Icon, key } = STATUS[entry.status];
                  return (
                    <>
                      <Icon size={12} aria-hidden="true" />
                      {t(key)}
                    </>
                  );
                })()}
              </span>
            )}
            <div className={styles['diffBody']}>
              {entry.status === 'changed' ? (
                <>
                  <p className={styles['was']} dir="auto">
                    <span className="sr-only">{`${t('history.before')}: `}</span>
                    {text(entry.before)}
                  </p>
                  <p dir="auto">
                    <span className="sr-only">{`${t('history.after')}: `}</span>
                    {text(entry.after)}
                  </p>
                </>
              ) : (
                <p dir="auto">{text(entry.status === 'added' ? entry.after : entry.before)}</p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default function HistoryDialog({
  page,
  open,
  onOpenChange,
}: {
  page: Page;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useT();
  const language = useSettingsStore((s) => s.language);
  const calendar = useSettingsStore((s) => s.calendar);
  const digits = useSettingsStore((s) => s.digits);
  const current = useWorkspaceStore((s) => s.pages[page.id]);
  const [metas, setMetas] = useState<SnapshotMeta[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ meta: SnapshotMeta; content: unknown } | 'error' | null>(null);
  const [view, setView] = useState<'changes' | 'preview'>('changes');
  const [showSame, setShowSame] = useState(false);
  const [label, setLabel] = useState('');

  const refresh = useCallback(async (): Promise<void> => {
    setMetas(await snapshotService.list(page.id));
  }, [page.id]);

  useEffect(() => {
    if (open) {
      void useWorkspaceStore.getState().flushContent().then(refresh);
    }
  }, [open, refresh]);

  useEffect(() => {
    let cancelled = false;
    setLoaded(null);
    if (!selectedId) return undefined;
    void snapshotService.load(selectedId).then((result) => {
      if (!cancelled) setLoaded(result ?? 'error');
    });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const diff = useMemo(
    () => (loaded && loaded !== 'error' ? diffDocs(loaded.content, current?.content ?? null) : []),
    [loaded, current?.content],
  );
  const stats = diffStats(diff);
  const fmt = (ts: number): string => formatDateTime(ts, { language, calendar, digits });
  const toast = useUiStore.getState().pushToast;

  const save = async (): Promise<void> => {
    await useWorkspaceStore.getState().flushContent();
    const fresh = useWorkspaceStore.getState().pages[page.id];
    if (!fresh) return;
    const record = await snapshotService.capture(fresh, 'manual', label.trim(), Date.now());
    setLabel('');
    await refresh();
    if (record) {
      setSelectedId(record.id);
      toast({ key: 'history.saved', tone: 'success' });
    }
  };

  const restore = async (): Promise<void> => {
    if (!loaded || loaded === 'error') return;
    await useWorkspaceStore.getState().flushContent();
    const fresh = useWorkspaceStore.getState().pages[page.id];
    // Safety copy first: the restore itself is then one click away from being undone.
    if (fresh) await snapshotService.capture(fresh, 'restore', '', Date.now());
    await applyPageContent(page.id, loaded.content);
    await refresh();
    toast({ key: 'history.restored', tone: 'success' });
    onOpenChange(false);
  };

  const remove = async (): Promise<void> => {
    if (!selectedId) return;
    await snapshotService.remove(selectedId);
    setSelectedId(null);
    await refresh();
    toast({ key: 'history.deleted', tone: 'info' });
  };

  const kindLabel = (kind: SnapshotMeta['kind']): string =>
    t(kind === 'auto' ? 'history.kind.auto' : kind === 'manual' ? 'history.kind.manual' : 'history.kind.restore');

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content
        title={t('history.title')}
        description={t('history.restore.note')}
        closeLabel={t('common.close')}
        size="lg"
      >
        <div className={styles['history']}>
          <div className={styles['historyList']}>
            <form
              className={styles['saveForm']}
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <input
                className={styles['input']}
                value={label}
                aria-label={t('history.save.prompt')}
                placeholder={t('history.save.prompt')}
                onChange={(event) => setLabel(event.target.value)}
              />
              <Button type="submit" size="sm">
                {t('history.save')}
              </Button>
            </form>
            {metas.length === 0 ? (
              <p className={styles['muted']}>{t('history.empty')}</p>
            ) : (
              <ul className={styles['versions']} aria-label={t('history.list')}>
                {metas.map((meta) => (
                  <li key={meta.id}>
                    <button
                      type="button"
                      className={styles['version']}
                      aria-pressed={meta.id === selectedId}
                      onClick={() => setSelectedId(meta.id)}
                    >
                      <span className={styles['versionTitle']} dir="auto">
                        {meta.label || fmt(meta.createdAt)}
                      </span>
                      <span className={styles['versionMeta']}>
                        {[
                          meta.label ? fmt(meta.createdAt) : '',
                          kindLabel(meta.kind),
                          t('history.size', { kb: Math.max(1, Math.round(meta.size / 1024)) }),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className={styles['historyDetail']}>
            {!selectedId ? (
              <p className={styles['muted']}>{t('history.pick')}</p>
            ) : loaded === null ? (
              <p role="status" className={styles['muted']}>
                {t('history.loading')}
              </p>
            ) : loaded === 'error' ? (
              <p role="alert" className="dc-error">
                {t('history.error')}
              </p>
            ) : (
              <>
                <div className={styles['detailBar']}>
                  <SegmentedControl
                    label={t('history.preview')}
                    value={view}
                    onValueChange={setView}
                    options={[
                      { value: 'changes', label: t('history.changes') },
                      { value: 'preview', label: t('history.preview') },
                    ]}
                  />
                  <Button size="sm" variant="primary" onClick={() => void restore()}>
                    <RotateCcw size={14} aria-hidden="true" />
                    {t('history.restore')}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => void remove()}>
                    <Trash2 size={14} aria-hidden="true" />
                    {t('history.delete')}
                  </Button>
                </div>
                {view === 'preview' ? (
                  <VersionPreview content={loaded.content} pageId={page.id} />
                ) : (
                  <>
                    <p className={styles['summary']} role="status">
                      {stats.added + stats.removed + stats.changed === 0
                        ? t('history.noChanges')
                        : t('history.summary', { added: stats.added, removed: stats.removed, changed: stats.changed })}
                    </p>
                    <label className={styles['check']}>
                      <input type="checkbox" checked={showSame} onChange={(event) => setShowSame(event.target.checked)} />
                      {t('history.showSame')}
                    </label>
                    <DiffList entries={diff} showSame={showSame} />
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}
