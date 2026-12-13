import { glassClass } from '@/ui/glass';
import { ChevronDown, FilePlus2, Plus, Redo2, Search, Settings2, Undo2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useT } from '@/i18n/useT';
import { useFeature } from '@/store/featuresStore';
import { useUiStore } from '@/store/uiStore';
import { DropdownMenu } from '@/ui/DropdownMenu';
import { PowerViewSettings } from '../power/PowerViewSettings';
import { TemplatesDialog } from '../power/TemplatesDialog';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { modKey } from '@/ui/platform';
import type { DatabaseController } from '../useDatabase';
import styles from '../database.module.css';
import { FilterPopover } from './FilterPopover';
import { PropertiesPopover, SortPopover } from './SortAndProps';
import { ViewSettingsPopover } from './ViewSettings';
import { ViewTabs } from './ViewTabs';

export interface ToolbarProps {
  ctrl: DatabaseController;
  panelId: string;
  filterOpen: boolean;
  onFilterOpenChange: (open: boolean) => void;
  onNewRow: () => void;
  /** Creates a row from a template (null = empty row) and starts editing/opening it. */
  onNewFromTemplate: (templateId: string | null) => void;
}

/** View tabs, search, filter, sort, properties, undo/redo and "New". Announces filter/sort changes. */
export function Toolbar({
  ctrl,
  panelId,
  filterOpen,
  onFilterOpenChange,
  onNewRow,
  onNewFromTemplate,
}: ToolbarProps) {
  const t = useT();
  const templatesOn = useFeature('templates');
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const templates = ctrl.meta.templates ?? [];
  const defaultTemplate = templatesOn ? templates.find((tpl) => tpl.id === ctrl.view.defaultTemplateId) : undefined;
  const isPower = ctrl.view.type === 'calendar' || ctrl.view.type === 'gallery' || ctrl.view.type === 'timeline';
  const announce = useUiStore((s) => s.announce);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const rowsRef = useRef(ctrl.rows.length);
  rowsRef.current = ctrl.rows.length;
  const propsRef = useRef(ctrl.meta.properties);
  propsRef.current = ctrl.meta.properties;

  const filterSig = JSON.stringify(ctrl.view.filter);
  const sortSig = JSON.stringify(ctrl.view.sorts);
  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) return;
    const id = setTimeout(
      () => announce(t('db.announce.filtered', { count: rowsRef.current })),
      600,
    );
    return () => clearTimeout(id);
  }, [filterSig, ctrl.search, announce, t]);
  useEffect(() => {
    if (!mounted.current) return;
    const first = ctrl.view.sorts[0];
    if (!first) return announce(t('db.announce.unsorted'));
    const name = propsRef.current.find((p) => p.id === first.propId)?.name ?? '';
    announce(
      t('db.announce.sorted', {
        name,
        direction: t(first.dir === 'asc' ? 'db.sort.asc' : 'db.sort.desc'),
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fires only when the sort signature changes
  }, [sortSig]);
  useEffect(() => {
    mounted.current = true;
  }, []);

  return (
    <div className={`${styles['toolbar']} ${glassClass('strong', 1)}`} role="toolbar" aria-label={t('db.toolbar.label')}>
      <ViewTabs ctrl={ctrl} panelId={panelId} />
      <div className={styles['toolGroup']}>
        {searchOpen || ctrl.search !== '' ? (
          <div className={styles['searchBox']}>
            <Search size={14} aria-hidden="true" />
            <input
              ref={searchRef}
              className={styles['searchInput']}
              type="search"
              dir="auto"
              aria-label={t('db.toolbar.search')}
              placeholder={t('db.toolbar.searchPlaceholder')}
              value={ctrl.search}
              onChange={(event) => ctrl.setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  ctrl.setSearch('');
                  setSearchOpen(false);
                }
              }}
            />
            <IconButton
              label={t('db.toolbar.clearSearch')}
              size="sm"
              tooltip={false}
              onClick={() => {
                ctrl.setSearch('');
                setSearchOpen(false);
              }}
            >
              <X size={13} aria-hidden="true" />
            </IconButton>
          </div>
        ) : (
          <IconButton label={t('db.toolbar.search')} size="sm" onClick={() => setSearchOpen(true)}>
            <Search size={15} aria-hidden="true" />
          </IconButton>
        )}
        <FilterPopover ctrl={ctrl} open={filterOpen} onOpenChange={onFilterOpenChange} />
        <SortPopover ctrl={ctrl} />
        {ctrl.view.type === 'table' ? null : isPower ? <PowerViewSettings ctrl={ctrl} /> : <ViewSettingsPopover ctrl={ctrl} />}
        {ctrl.view.type === 'board' || isPower ? null : <PropertiesPopover ctrl={ctrl} />}
        <IconButton
          label={t('db.undo')}
          shortcut={`${modKey()}Z`}
          size="sm"
          disabled={!ctrl.canUndo}
          onClick={ctrl.undo}
        >
          <Undo2 size={15} aria-hidden="true" className="flip-rtl" />
        </IconButton>
        <IconButton
          label={t('db.redo')}
          shortcut={`${modKey()}⇧Z`}
          size="sm"
          disabled={!ctrl.canRedo}
          onClick={ctrl.redo}
        >
          <Redo2 size={15} aria-hidden="true" className="flip-rtl" />
        </IconButton>
        <div className={styles['splitButton']}>
          <Button
            size="sm"
            variant="primary"
            onClick={() => (defaultTemplate ? onNewFromTemplate(defaultTemplate.id) : onNewRow())}
          >
            <Plus size={14} aria-hidden="true" />
            {t('db.toolbar.new')}
          </Button>
          {templatesOn ? (
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <IconButton label={t('tpl.newMenu')} size="sm" tooltip={false}>
                  <ChevronDown size={14} aria-hidden="true" />
                </IconButton>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content>
                <DropdownMenu.Item icon={<FilePlus2 size={14} />} onSelect={() => onNewFromTemplate(null)}>
                  {t('tpl.empty')}
                </DropdownMenu.Item>
                {templates.map((tpl) => (
                  <DropdownMenu.Item key={tpl.id} icon={<FilePlus2 size={14} />} onSelect={() => onNewFromTemplate(tpl.id)}>
                    {tpl.name}
                    {tpl.id === ctrl.view.defaultTemplateId ? ` · ${t('tpl.isDefault')}` : ''}
                  </DropdownMenu.Item>
                ))}
                <DropdownMenu.Separator />
                <DropdownMenu.Item icon={<Settings2 size={14} />} onSelect={() => setTemplatesOpen(true)}>
                  {t('tpl.manage')}
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          ) : null}
        </div>
        {templatesOn ? <TemplatesDialog ctrl={ctrl} open={templatesOpen} onOpenChange={setTemplatesOpen} /> : null}
      </div>
    </div>
  );
}
