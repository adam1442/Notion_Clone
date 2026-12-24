import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { platform } from '@/app/services';
import { getPluginHost, usePluginStore, type PluginRecord } from '@/plugins';
import { Button } from '@/ui/Button';
import { Markdown } from '@/ui/markdown';
import { UiIcon } from '@/ui/icons/UiIcon';
import { openExternalConfirmed, pluginsFolder, restartPlugin, togglePlugin, uninstallPlugin, reloadWindow } from './actions';
import { readPluginBytes, readPluginText } from './assets';
import { describeFeatures } from './features';
import { ErrorNotice, PluginIcon, Spinner, copyText } from './parts';
import { Publisher } from './PluginRow';
import { formatBytes, formatDate, formatMs, isLocked, statusLabel } from './presentation';
import { setUi, usePluginUi, updateIdSet, type DetailTab } from './store';
import { S } from './strings';
import { useBlobImages } from './useBlobImages';

const TABS: readonly DetailTab[] = ['details', 'features', 'changelog', 'runtime', 'dependencies'];

function usePluginText(record: PluginRecord, path: string | undefined): string | null | undefined {
  const [text, setText] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setText(undefined);
    if (!path) {
      setText(null);
      return;
    }
    void readPluginText(record.id, path).then((t) => live && setText(t));
    return () => {
      live = false;
    };
  }, [record.id, record.version, path]);
  return text;
}

function Doc({ record, path, empty }: { record: PluginRecord; path: string | undefined; empty: string }) {
  const text = usePluginText(record, path);
  const read = useCallback((p: string) => readPluginBytes(record.id, p), [record.id]);
  const resolveImage = useBlobImages(text ?? null, read);
  if (text === undefined) return <div className="pm-sub"><Spinner /> {S.loading}</div>;
  if (!text) return <div className="pm-sub">{empty}</div>;
  return <Markdown source={text} resolveImage={resolveImage} onOpenLink={(url) => void openExternalConfirmed(url)} />;
}

function FeaturesTab({ record }: { record: PluginRecord }) {
  const groups = useMemo(() => describeFeatures(record.manifest), [record.manifest]);
  if (groups.length === 0) return <div className="pm-sub">{S.noFeatures}</div>;
  return (
    <div className="pm-features">
      {groups.map((g) => (
        <section key={g.id}>
          <h4 className="pm-section-title">{g.title} <span className="pm-count">{g.items.length}</span></h4>
          <ul className="pm-feature-list">
            {g.items.map((item, i) => (
              <li key={i}>
                <span dir="auto">{item.title}</span>
                {item.detail && <span className="pm-sub" dir="auto"> — {item.detail}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function useLogLines(id: string): { lines: { t: number; level: string; message: string }[]; clear(): void } {
  const [lines, setLines] = useState<{ t: number; level: string; message: string }[]>([]);
  const clearRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    let off: (() => void) | undefined;
    let live = true;
    void getPluginHost().then((host) => {
      if (!live) return;
      const log = host.getLog(id);
      const refresh = (): void => setLines(log.snapshot().slice(-200).map((l) => ({ ...l })));
      refresh();
      clearRef.current = () => {
        log.clear();
        refresh();
      };
      off = log.onDidAppend(refresh);
    });
    return () => {
      live = false;
      off?.();
    };
  }, [id]);
  return { lines, clear: () => clearRef.current() };
}

function RuntimeTab({ record }: { record: PluginRecord }) {
  const { lines, clear } = useLogLines(record.id);
  const working = usePluginUi((s) => s.working.has(record.id));
  const logText = lines.map((l) => `${new Date(l.t).toISOString()} [${l.level}] ${l.message}`).join('\n');
  const logRef = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length]);
  return (
    <div>
      <dl className="pm-meta">
        <dt>{S.runtime.state}</dt>
        <dd>{statusLabel(record)}</dd>
        <dt>{S.runtime.activatedBy}</dt>
        <dd>{record.activatedBy ?? S.runtime.notActivated}</dd>
        <dt>{S.runtime.activationTime}</dt>
        <dd>{formatMs(record.activationMs)}</dd>
        <dt>{S.runtime.errorBudget}</dt>
        <dd>{record.recentFailures} / 3 failures in the last 10 minutes</dd>
      </dl>
      {(record.lastError || record.reason) && <ErrorNotice message={record.lastError ?? record.reason ?? ''} record={record} />}
      <div className="pm-actions">
        <Button loading={working} disabled={!record.enabled || record.manifest.kind === 'builtin'} onClick={() => void restartPlugin(record)}>{S.actions.restart}</Button>
      </div>
      <div className="pm-section-title">{S.runtime.log}</div>
      <pre ref={logRef} className="pm-log" tabIndex={0} aria-label={S.runtime.log} dir="ltr">{logText || S.noLog}</pre>
      <div className="pm-actions">
        <Button size="sm" disabled={lines.length === 0} onClick={() => void copyText(logText, 'Log')}>{S.actions.copy}</Button>
        <Button size="sm" disabled={lines.length === 0} onClick={clear}>{S.actions.clear}</Button>
      </div>
    </div>
  );
}

function DependenciesTab({ record }: { record: PluginRecord }) {
  const plugins = usePluginStore((s) => s.plugins);
  const deps = Object.entries(record.manifest.extensionDependencies);
  return (
    <div>
      {deps.length === 0 ? (
        <div className="pm-sub">{S.noDependencies}</div>
      ) : (
        <ul className="pm-feature-list">
          {deps.map(([id, range]) => {
            const found = plugins.find((p) => p.id === id);
            return (
              <li key={id}>
                <code>{id}</code> <span className="pm-sub">requires {range}</span> — {found ? `installed (${found.version}${found.enabled ? '' : ', disabled'})` : 'not installed'}
              </li>
            );
          })}
        </ul>
      )}
      {record.dependents.length > 0 && (
        <>
          <h4 className="pm-section-title">Required by</h4>
          <ul className="pm-feature-list">{record.dependents.map((d) => <li key={d}><code>{d}</code></li>)}</ul>
        </>
      )}
    </div>
  );
}

async function directorySize(path: string, budget: { left: number }): Promise<number> {
  let total = 0;
  for (const entry of await platform().fs.readDir(path)) {
    if (budget.left-- <= 0) break;
    total += entry.kind === 'dir' ? await directorySize(entry.path, budget) : entry.size;
  }
  return total;
}

function useSizeOnDisk(record: PluginRecord): string {
  const [size, setSize] = useState('…');
  useEffect(() => {
    let live = true;
    if (record.manifest.kind === 'builtin') {
      setSize('Bundled with the IDE');
      return;
    }
    if (record.source === 'dev-folder') {
      setSize('Development folder');
      return;
    }
    setSize('…');
    void (async () => {
      try {
        const bytes = await directorySize(`${await pluginsFolder()}/installed/${record.id}/${record.version}`, { left: 5000 });
        if (live) setSize(formatBytes(bytes));
      } catch {
        if (live) setSize('—');
      }
    })();
    return () => {
      live = false;
    };
  }, [record.id, record.version, record.source, record.manifest.kind]);
  return size;
}

export function PluginDetail({ record }: { record: PluginRecord }) {
  const m = record.manifest;
  const tab = usePluginUi((s) => s.detailTab);
  const verified = usePluginUi((s) => s.verifiedPublishers.has(m.publisher.toLowerCase()));
  const pending = usePluginUi((s) => s.pending[record.id]);
  const working = usePluginUi((s) => s.working.has(record.id));
  const updates = usePluginUi((s) => s.updates);
  const update = updateIdSet(updates).has(record.id) ? updates.find((u) => u.id === record.id) : undefined;
  const size = useSizeOnDisk(record);
  const locked = isLocked(record);
  const enabled = pending ?? record.enabled;
  const tabsRef = useRef<HTMLDivElement>(null);

  const onTabKey = (e: React.KeyboardEvent): void => {
    const i = TABS.indexOf(tab);
    const next = e.key === 'ArrowRight' ? TABS[Math.min(TABS.length - 1, i + 1)] : e.key === 'ArrowLeft' ? TABS[Math.max(0, i - 1)] : null;
    if (!next) return;
    e.preventDefault();
    setUi({ detailTab: next });
    requestAnimationFrame(() => tabsRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus());
  };

  return (
    <div className="pm-detail" tabIndex={-1} data-pm-detail>
      <div className="pm-detail-head">
        <PluginIcon id={record.id} version={record.version} name={m.displayName} iconPath={m.icon} size={64} />
        <div className="pm-detail-title">
          <h3 className="pm-detail-name" dir="auto">{m.displayName}</h3>
          <div className="pm-sub"><Publisher name={m.publisher} verified={verified} /><code>{record.id}</code> · v{record.version}</div>
          <p className="pm-desc" dir="auto">{m.description}</p>
        </div>
      </div>
      {record.requiresReload && (
        <div className="pm-note" data-tone="warn" role="status">
          {S.reloadBanner} <Button size="sm" onClick={reloadWindow}>{S.actions.reloadWindow}</Button>
        </div>
      )}
      {locked && <div className="pm-note" data-tone="info"><UiIcon name="lock" size={12} /> {S.lockedBuiltin}</div>}
      <div className="pm-actions">
        {!locked && (
          <Button variant={enabled ? 'default' : 'primary'} loading={pending !== undefined || working} onClick={() => void togglePlugin(record, !enabled)}>
            {enabled ? S.actions.disable : S.actions.enable}
          </Button>
        )}
        {update && <Button variant="primary">{`${S.actions.update} to ${update.latestVersion}`}</Button>}
        {m.kind !== 'builtin' && <Button variant="danger" disabled={working} onClick={() => void uninstallPlugin(record)}>{S.actions.uninstall}</Button>}
      </div>
      <dl className="pm-meta">
        <dt>{S.meta.kind}</dt><dd>{S.kinds[m.kind]}</dd>
        <dt>{S.meta.source}</dt><dd>{S.sources[record.source]}</dd>
        <dt>{S.meta.size}</dt><dd>{size}</dd>
        <dt>{S.meta.installed}</dt><dd>{record.source === 'builtin' ? '—' : formatDate(record.installedAt)}</dd>
        {m.license && (<><dt>{S.meta.license}</dt><dd>{m.license}</dd></>)}
        {m.categories.length > 0 && (<><dt>{S.meta.categories}</dt><dd>{m.categories.join(', ')}</dd></>)}
      </dl>
      <div ref={tabsRef} className="pm-subtabs" role="tablist" aria-label="Plugin details" onKeyDown={onTabKey}>
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" id={`pm-tab-${t}`} aria-selected={tab === t} aria-controls="pm-tabpanel" tabIndex={tab === t ? 0 : -1} className="pm-subtab" onClick={() => setUi({ detailTab: t })}>
            {S.detailTabs[t]}
          </button>
        ))}
      </div>
      <div id="pm-tabpanel" role="tabpanel" aria-labelledby={`pm-tab-${tab}`} className="pm-tabpanel">
        {tab === 'details' && <Doc record={record} path={m.readme} empty={S.noReadme} />}
        {tab === 'features' && <FeaturesTab record={record} />}
        {tab === 'changelog' && <Doc record={record} path={m.changelog} empty={S.noChangelog} />}
        {tab === 'runtime' && <RuntimeTab record={record} />}
        {tab === 'dependencies' && <DependenciesTab record={record} />}
      </div>
    </div>
  );
}

