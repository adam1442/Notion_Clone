import { buildDaftarFile } from '@/core/io/bundle';
import { databaseToCsv, exportPagesToFiles } from '@/core/io/mdExport';
import { collectAssetIds } from '@/core/editor/docQuery';
import { dayId } from '@/core/repo/backupRepo';
import { bundleRepo } from '@/core/repo/bundleRepo';
import { assetRepo } from '@/core/repo/assetRepo';
import type { Asset, ID, Page } from '@/core/model/types';
import { translate } from '@/i18n';
import { useDatabaseStore } from '@/store/databaseStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { downloadBlob, zipFiles } from './files';

declare const __APP_VERSION__: string | undefined;
const appVersion = (): string => (typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '1.0.0');

function toast(key: 'data.exported' | 'data.exportFailed', name = ''): void {
  useUiStore.getState().pushToast({
    key,
    params: { name },
    tone: key === 'data.exported' ? 'success' : 'danger',
  });
}

/** Excel needs the BOM to read UTF-8 (Persian) CSV correctly. */
const CSV_BOM = '\uFEFF';

export async function exportWorkspaceJson(): Promise<void> {
  try {
    const ws = useWorkspaceStore.getState();
    await ws.flushContent();
    await ws.settled();
    const bundle = await bundleRepo.readAll();
    const { language, theme, calendar, digits, accent, density, rowOpen } = useSettingsStore.getState();
    const file = await buildDaftarFile({
      ...bundle,
      prefs: { language, theme, calendar, digits, accent, density, rowOpen },
      now: Date.now(),
      appVersion: appVersion(),
    });
    const name = `daftar-${dayId(Date.now())}.daftar.json`;
    downloadBlob(name, new Blob([JSON.stringify(file)], { type: 'application/json' }));
    toast('data.exported', name);
  } catch {
    toast('data.exportFailed');
  }
}

async function loadAssets(pages: readonly Page[]): Promise<Map<ID, { asset: Asset; bytes: Uint8Array }>> {
  const ids = new Set<ID>();
  for (const page of pages) for (const id of collectAssetIds(page.content)) ids.add(id);
  const out = new Map<ID, { asset: Asset; bytes: Uint8Array }>();
  for (const id of ids) {
    const asset = await assetRepo.get(id);
    if (asset) out.set(id, { asset, bytes: new Uint8Array(await asset.blob.arrayBuffer()) });
  }
  return out;
}

/** Exports the given pages (and their sub-pages) as Markdown; a lone text-only page is a plain `.md`. */
export async function exportPagesMarkdown(ids: readonly ID[]): Promise<void> {
  try {
    const ws = useWorkspaceStore.getState();
    await ws.flushContent();
    const pages = new Map(Object.entries(useWorkspaceStore.getState().pages));
    const metas = new Map(Object.entries(useDatabaseStore.getState().metas));
    const assets = await loadAssets([...pages.values()]);
    const untitled = translate(useSettingsStore.getState().language, 'page.untitled');
    const files = exportPagesToFiles(ids, { pages, metas, assets, untitled });
    const single = files.length === 1 ? files[0] : undefined;
    if (single && typeof single.data === 'string') {
      const name = single.path.split('/').pop() ?? 'page.md';
      downloadBlob(name, new Blob([single.data], { type: 'text/markdown;charset=utf-8' }));
      toast('data.exported', name);
      return;
    }
    const name = `daftar-markdown-${dayId(Date.now())}.zip`;
    downloadBlob(name, zipFiles(files));
    toast('data.exported', name);
  } catch {
    toast('data.exportFailed');
  }
}

export async function exportWorkspaceMarkdown(): Promise<void> {
  const pages = Object.values(useWorkspaceStore.getState().pages);
  const roots = pages.filter((p) => p.parentId === null && p.archivedAt === null).sort((a, b) => (a.order < b.order ? -1 : 1));
  await exportPagesMarkdown(roots.map((p) => p.id));
}

export function exportDatabaseCsv(databaseId: ID): void {
  const meta = useDatabaseStore.getState().metas[databaseId];
  const page = useWorkspaceStore.getState().pages[databaseId];
  if (!meta || !page) {
    toast('data.exportFailed');
    return;
  }
  const rows = Object.values(useWorkspaceStore.getState().pages)
    .filter((p) => p.parentId === databaseId && p.archivedAt === null)
    .sort((a, b) => (a.order < b.order ? -1 : 1));
  const name = `${page.title.trim().replace(/[\\/:*?"<>|]/g, ' ') || 'database'}.csv`;
  downloadBlob(name, new Blob([CSV_BOM, databaseToCsv(meta, rows)], { type: 'text/csv;charset=utf-8' }));
  toast('data.exported', name);
}
