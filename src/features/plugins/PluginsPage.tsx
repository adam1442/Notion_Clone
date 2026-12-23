import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { Button } from '@/ui/Button';
import { installFromDroppedFile, installFromFile } from './actions';
import { hasCatalogSource, useCatalogSources } from './catalog';
import { InstalledTab } from './InstalledTab';
import { MarketplaceTab, UpdatesTab } from './MarketplaceTab';
import { SettingsTab } from './SettingsTab';
import { setUi, usePluginUi, type PageTab } from './store';
import { S } from './strings';
import './plugins.css';

/** Settings ▸ Plugins. Lazy: nothing of this module is evaluated before the page is opened. */
export function PluginsPage() {
  const tab = usePluginUi((s) => s.tab);
  const sources = useCatalogSources((s) => s.sources);
  const hasSource = useCatalogSources(hasCatalogSource);
  const hasUpdates = sources.some((s) => s.installedUpdates);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  const tabs: { id: PageTab; title: string }[] = [
    { id: 'installed', title: S.tabs.installed },
    ...(hasSource ? [{ id: 'marketplace' as const, title: S.tabs.marketplace }] : []),
    ...(hasUpdates ? [{ id: 'updates' as const, title: S.tabs.updates }] : []),
    { id: 'settings', title: S.tabs.settings },
  ];
  const active = tabs.some((t) => t.id === tab) ? tab : 'installed';
  const source = sources[0];

  // The source can disappear while its tab is open.
  useEffect(() => {
    if (active !== tab) setUi({ tab: active });
  }, [active, tab]);

  const onTabKey = (e: KeyboardEvent): void => {
    const i = tabs.findIndex((t) => t.id === active);
    const next = e.key === 'ArrowRight' ? tabs[Math.min(tabs.length - 1, i + 1)] : e.key === 'ArrowLeft' ? tabs[Math.max(0, i - 1)] : null;
    if (!next) return;
    e.preventDefault();
    setUi({ tab: next.id });
    requestAnimationFrame(() => (e.currentTarget as HTMLElement).querySelector<HTMLElement>('[aria-selected="true"]')?.focus());
  };

  const hasFiles = (e: DragEvent): boolean => Array.from(e.dataTransfer?.types ?? []).includes('Files');

  return (
    <div
      className="pm"
      data-dragging={dragging || undefined}
      onDragEnter={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => hasFiles(e) && e.preventDefault()}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        const file = e.dataTransfer.files[0];
        if (file) void installFromDroppedFile(file);
      }}
    >
      <div className="pm-head">
        <div className="pm-tabs" role="tablist" aria-label="Plugin sections" onKeyDown={onTabKey}>
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" id={`pm-page-${t.id}`} aria-selected={active === t.id} aria-controls="pm-page-panel" tabIndex={active === t.id ? 0 : -1} className="pm-tab" onClick={() => setUi({ tab: t.id })}>
              {t.title}
            </button>
          ))}
        </div>
        <Button onClick={() => void installFromFile()}>{S.installFromFile}</Button>
      </div>
      <div id="pm-page-panel" role="tabpanel" aria-labelledby={`pm-page-${active}`} className="pm-body">
        {active === 'installed' && <InstalledTab />}
        {active === 'marketplace' && source && <MarketplaceTab source={source} />}
        {active === 'updates' && source && <UpdatesTab source={sources.find((s) => s.installedUpdates) ?? source} />}
        {active === 'settings' && <SettingsTab />}
      </div>
      {dragging && <div className="pm-drop" aria-hidden>{S.dropHint}</div>}
    </div>
  );
}

export default PluginsPage;
