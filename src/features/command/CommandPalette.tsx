import { glassClass } from '@/ui/glass';
import * as Radix from '@radix-ui/react-dialog';
import { Command } from 'cmdk';
import {
  BookTemplate,
  Clock,
  Database,
  FilePlus2,
  FileText,
  Focus,
  Keyboard,
  Languages,
  Link2,
  LifeBuoy,
  Lock,
  Moon,
  PanelLeft,
  Printer,
  Settings,
  Sun,
  Trash2,
  ArrowDownUp,
  Copy,
  MoveHorizontal,
  Download,
  Search,
  type LucideIcon, Network } from 'lucide-react';
import { useFeaturesStore } from '@/store/featuresStore';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMatch, useNavigate } from 'react-router-dom';
import { extractDocText } from '@/core/search/extract';
import { tokenize, normalizeText } from '@/core/search/normalize';
import type { SearchHit } from '@/core/search/engine';
import { buildSnippet, type SnippetPart } from '@/core/search/snippet';
import { rowPropsText } from '@/core/search/extract';
import { TEMPLATE_IDS, TEMPLATE_ICONS } from '@/core/templates/templates';
import type { ID, Page } from '@/core/model/types';
import { createFromTemplate } from '@/features/templates/createFromTemplate';
import { usePageActions } from '@/features/sidebar/usePageActions';
import type { MessageKey } from '@/i18n';
import { useFormat, useT } from '@/i18n/useT';
import { useDatabaseStore } from '@/store/databaseStore';
import { useRecentStore } from '@/store/recentStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { InertApp } from '@/ui/InertApp';
import { Kbd } from '@/ui/Kbd';
import { modKey } from '@/ui/platform';
import { getSearchClient } from './searchClient';
import styles from './CommandPalette.module.css';
import { usePageCommands } from './pageCommands';

interface ActionDef {
  id: string;
  label: string;
  keywords: string;
  icon: LucideIcon | null;
  emoji?: string;
  shortcut?: string;
  run: () => void;
}

interface PageResult {
  page: Page;
  titleParts: SnippetPart[] | null;
  snippet: SnippetPart[] | null;
  context: string;
}

function Highlighted({ parts, fallback }: { parts: SnippetPart[] | null; fallback: string }): ReactNode {
  if (!parts) return fallback;
  return parts.map((part, i) =>
    part.hit ? (
      <mark key={i} className={styles['mark']}>
        {part.text}
      </mark>
    ) : (
      <span key={i}>{part.text}</span>
    ),
  );
}

// Key-cap glyphs, not words: the same on every language.
const KEY_ESC = 'Esc';
const KEY_UP = '↑';
const KEY_DOWN = '↓';
const KEY_ENTER = '↵';

const MAX_PAGE_RESULTS = 12;
const MAX_ACTION_RESULTS = 8;

export default function CommandPalette() {
  const t = useT();
  const fmt = useFormat();
  const navigate = useNavigate();
  const pageActions = usePageActions();
  const open = useUiStore((s) => s.searchOpen);
  const setOpen = useUiStore((s) => s.setSearchOpen);
  const pages = useWorkspaceStore((s) => s.pages);
  const metas = useDatabaseStore((s) => s.metas);
  const recentIds = useRecentStore((s) => s.ids);
  const language = useSettingsStore((s) => s.language);
  const resolvedTheme = useSettingsStore((s) => s.resolvedTheme);
  const currentId = useMatch('/p/:id')?.params['id'] ?? null;
  const pageCommands = usePageCommands(currentId);

  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const afterClose = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setHits([]);
    }
  }, [open]);

  // Full-text search runs in the worker; until its index is ready a title-only scan keeps the palette useful.
  useEffect(() => {
    if (!open || tokenize(query).length === 0) {
      setHits([]);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      const client = getSearchClient();
      if (client.isReady) {
        void client.search(query, 30).then((found) => {
          if (!cancelled) setHits(found);
        });
        return;
      }
      const needle = normalizeText(query.trim());
      const scan = Object.values(pages)
        .filter((p) => p.archivedAt === null && normalizeText(p.title).includes(needle))
        .slice(0, 30)
        .map<SearchHit>((p) => ({
          id: p.id,
          score: 1,
          terms: tokenize(query),
          title: p.title,
          kind: p.kind,
          icon: p.icon,
          parentId: p.parentId,
        }));
      setHits(scan);
    }, 60);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open, pages]);

  const titleOf = (page: Page): string => (page.title.trim() ? page.title : t('page.untitled'));

  const pageResults = useMemo<PageResult[]>(() => {
    const out: PageResult[] = [];
    for (const hit of hits) {
      const page = pages[hit.id];
      if (!page || page.archivedAt !== null) continue;
      const parent = page.parentId ? pages[page.parentId] : undefined;
      const body = out.length < 8 ? extractDocText(page.content, 20_000) : '';
      const props = parent && out.length < 8 ? rowPropsText(page, metas[parent.id]) : '';
      out.push({
        page,
        titleParts: buildSnippet(page.title, hit.terms, 30),
        snippet: buildSnippet(body, hit.terms) ?? buildSnippet(props, hit.terms),
        context: parent ? (parent.title.trim() ? parent.title : t('page.untitled')) : '',
      });
      if (out.length >= MAX_PAGE_RESULTS) break;
    }
    return out;
  }, [hits, pages, metas, t]);

  const recentPages = useMemo(
    () =>
      recentIds
        .map((id) => pages[id])
        .filter((p): p is Page => p !== undefined && p.archivedAt === null && p.id !== currentId),
    [recentIds, pages, currentId],
  );

  const actions = useMemo<ActionDef[]>(() => {
    const settings = useSettingsStore.getState();
    const ui = useUiStore.getState();
    const list: ActionDef[] = [
      { id: 'new-page', label: t('act.newPage'), keywords: 'new page create', icon: FilePlus2, run: () => pageActions.create(null) },
      { id: 'new-db', label: t('act.newDatabase'), keywords: 'new database table board create', icon: Database, run: () => pageActions.createDatabase(null) },
      ...TEMPLATE_IDS.map<ActionDef>((id) => ({
        id: `tpl-${id}`,
        label: t('act.newFromTemplate', { name: t(`tpl.${id}.title` as MessageKey) }),
        keywords: 'template new',
        icon: null,
        emoji: TEMPLATE_ICONS[id],
        run: () => {
          void createFromTemplate(id).then((rootId) => navigate(`/p/${rootId}`));
        },
      })),
      ...pageCommands,
      {
        id: 'theme',
        label: resolvedTheme === 'dark' ? t('act.themeLight') : t('act.themeDark'),
        keywords: 'theme dark light mode appearance تم تیره روشن',
        icon: resolvedTheme === 'dark' ? Sun : Moon,
        run: () => settings.update('theme', resolvedTheme === 'dark' ? 'light' : 'dark'),
      },
      {
        id: 'language',
        label: t('act.language', { language: t(language === 'fa' ? 'act.langName.en' : 'act.langName.fa') }),
        keywords: 'language persian english فارسی انگلیسی زبان',
        icon: Languages,
        run: () => settings.update('language', language === 'fa' ? 'en' : 'fa'),
      },
      ...(useFeaturesStore.getState().flags.graph
        ? [{ id: 'graph', label: t('act.graph'), keywords: 'graph network links relations گراف شبکه', icon: Network, run: () => ui.setGraphOpen(true) }]
        : []),
      { id: 'settings', label: t('act.settings'), keywords: 'settings preferences تنظیمات', icon: Settings, run: () => ui.setSettingsOpen(true) },
      {
        id: 'data',
        label: t('act.data'),
        keywords: 'import export backup restore json markdown csv notion پشتیبان',
        icon: Download,
        run: () => ui.setDataOpen(true),
      },
      {
        id: 'trash',
        label: t('act.trash'),
        keywords: 'trash deleted bin سطل زباله',
        icon: Trash2,
        run: () => {
          useUiStore.getState().setSidebarOpen(true);
          requestAnimationFrame(() => {
            const toggle = document.querySelector<HTMLButtonElement>('#sidebar-trash-title button');
            if (toggle?.getAttribute('aria-expanded') === 'false') toggle.click();
            toggle?.focus();
          });
        },
      },
      {
        id: 'focus',
        label: ui.focusMode ? t('act.focusOff') : t('act.focusOn'),
        keywords: 'focus mode zen distraction حالت تمرکز',
        icon: Focus,
        shortcut: `${modKey()}⇧F`,
        run: () => ui.setFocusMode(!ui.focusMode),
      },
      { id: 'sidebar', label: t('act.sidebar'), keywords: 'sidebar toggle', icon: PanelLeft, shortcut: `${modKey()}\\`, run: () => ui.toggleSidebar() },
      { id: 'shortcuts', label: t('act.shortcuts'), keywords: 'keyboard shortcuts help میانبر', icon: Keyboard, shortcut: `${modKey()}/`, run: () => ui.setShortcutsOpen(true) },
      { id: 'tour', label: t('act.tour'), keywords: 'tour onboarding welcome help راهنما', icon: LifeBuoy, run: () => ui.setTourOpen(true) },
    ];
    return list;
    // `open` re-evaluates the toggles (focus mode) each time the palette is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, pageActions, navigate, pageCommands, resolvedTheme, language, open]);

  const needle = normalizeText(query.trim());
  const visibleActions = useMemo(() => {
    if (needle === '') return actions;
    return actions
      .filter((a) => normalizeText(`${a.label} ${a.keywords}`).includes(needle))
      .slice(0, MAX_ACTION_RESULTS);
  }, [actions, needle]);

  const searching = tokenize(query).length > 0;
  const total = searching ? pageResults.length + visibleActions.length : recentPages.length + visibleActions.length;
  const status = searching
    ? total === 0
      ? t('cmd.none')
      : t('cmd.results', { count: fmt.number(total) })
    : '';

  const choose = (run: () => void): void => {
    afterClose.current = run;
    setOpen(false);
  };

  const openPage = (id: ID): void => choose(() => {
    useRecentStore.getState().visit(id);
    navigate(`/p/${id}`);
  });

  const pageItem = (page: Page, parts: PageResult | null, key: string): ReactNode => (
    <Command.Item key={key} value={`page-${page.id}`} className={styles['item']} onSelect={() => openPage(page.id)}>
      <span className={styles['itemIcon']} aria-hidden="true">
        {page.icon ?? (page.kind === 'database' ? '🗃️' : <FileText size={16} />)}
      </span>
      <span className={styles['itemBody']}>
        <span className={styles['itemTitle']}>
          <Highlighted parts={parts?.titleParts ?? null} fallback={titleOf(page)} />
        </span>
        {parts?.snippet ? (
          <span className={styles['snippet']}>
            <Highlighted parts={parts.snippet} fallback="" />
          </span>
        ) : null}
      </span>
      {parts?.context ? <span className={styles['context']}>{parts.context}</span> : null}
    </Command.Item>
  );

  const actionItem = (action: ActionDef): ReactNode => {
    const Icon = action.icon;
    return (
      <Command.Item key={action.id} value={`action-${action.id}`} className={styles['item']} onSelect={() => choose(action.run)}>
        <span className={styles['itemIcon']} aria-hidden="true">
          {Icon ? <Icon size={16} /> : action.emoji}
        </span>
        <span className={styles['itemBody']}>
          <span className={styles['itemTitle']}>{action.label}</span>
        </span>
        {action.shortcut ? <Kbd>{action.shortcut}</Kbd> : null}
      </Command.Item>
    );
  };

  return (
    <Radix.Root open={open} onOpenChange={setOpen}>
      <Radix.Portal>
        <Radix.Overlay className={`${styles['overlay']} glass-dim`} />
        <Radix.Content
          className={`${styles['content']} ${glassClass('strong', 3)}`}
          data-glass-sheet=""
          onCloseAutoFocus={(event) => {
            // Default: Radix returns focus to what had it before (the editor, a button...).
            // When an item was chosen, the item's own action decides where focus goes.
            const run = afterClose.current;
            afterClose.current = null;
            if (run) {
              event.preventDefault();
              run();
            }
          }}
        >
          <Radix.Title className="sr-only">{t('cmd.title')}</Radix.Title>
          <Radix.Description className="sr-only">{t('cmd.description')}</Radix.Description>
          <Command label={t('cmd.title')} shouldFilter={false} loop className={styles['root']}>
            <div className={styles['inputRow']}>
              <Search size={16} aria-hidden="true" className={styles['inputIcon']} />
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder={t('cmd.placeholder')}
                className={styles['input']}
                aria-label={t('cmd.title')}
                dir="auto"
              />
              <Kbd>{KEY_ESC}</Kbd>
            </div>
            <Command.List className={styles['list']} label={t('cmd.title')}>
              {searching && total === 0 ? (
                <Command.Empty className={styles['empty']}>{t('cmd.none')}</Command.Empty>
              ) : null}
              {!searching && recentPages.length > 0 ? (
                <Command.Group heading={t('cmd.recent')} className={styles['group']}>
                  {recentPages.map((page) => pageItem(page, null, `recent-${page.id}`))}
                </Command.Group>
              ) : null}
              {searching && pageResults.length > 0 ? (
                <Command.Group heading={t('cmd.pages')} className={styles['group']}>
                  {pageResults.map((result) => pageItem(result.page, result, `hit-${result.page.id}`))}
                </Command.Group>
              ) : null}
              {visibleActions.length > 0 ? (
                <Command.Group heading={t('cmd.actions')} className={styles['group']}>
                  {visibleActions.map(actionItem)}
                </Command.Group>
              ) : null}
            </Command.List>
            <div className={styles['footer']} aria-hidden="true">
              <span>
                <Kbd>{KEY_UP}</Kbd> <Kbd>{KEY_DOWN}</Kbd> {t('cmd.hintMove')}
              </span>
              <span>
                <Kbd>{KEY_ENTER}</Kbd> {t('cmd.hintOpen')}
              </span>
            </div>
          </Command>
          {/* Announces result counts; cmdk itself does not. Inside the dialog so `inert` does not mute it. */}
          <div role="status" aria-live="polite" className="sr-only">
            {status}
          </div>
          <InertApp />
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}

// Re-exported icon set used by pageCommands (kept here so lucide tree-shaking stays in one chunk).
export const PALETTE_ICONS = { Clock, Copy, Link2, Lock, MoveHorizontal, Printer, ArrowDownUp, BookTemplate };
