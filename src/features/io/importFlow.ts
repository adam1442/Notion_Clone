import {
  parseDaftarFile,
  planMerge,
  remapBundle,
  type Bundle,
  type Issue,
} from '@/core/io/bundle';
import { buildCsvDatabase, csvPreview, planFileImport, type CsvPreview, type ImportResult } from '@/core/io/importer';
import type { ColumnGuess } from '@/core/io/csv';
import { generateKeyBetween } from '@/core/lib/fractionalIndex';
import { newId } from '@/core/model/ids';
import type { ID, Page, Prefs } from '@/core/model/types';
import { bundleRepo } from '@/core/repo/bundleRepo';
import { translate } from '@/i18n';
import { useSettingsStore } from '@/store/settingsStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { lastRootOrder, persistBundle } from './applyBundle';
import { readFileList } from './files';
import { htmlToText } from './sanitizeHtml';

/** What the review step shows. Parsing is separate from committing so nothing is written before confirmation. */
export type Prepared =
  | { kind: 'empty' }
  | { kind: 'invalid'; issues: Issue[] }
  | { kind: 'daftar'; bundle: Bundle; prefs: Partial<Prefs>; removedUrls: number }
  | { kind: 'files'; result: ImportResult }
  | { kind: 'csv'; preview: CsvPreview; name: string };

export type ConflictMode = 'duplicate' | 'merge';

const names = () => {
  const language = useSettingsStore.getState().language;
  return {
    imported: translate(language, 'data.import.source.daftar'),
    untitled: translate(language, 'page.untitled'),
    defaultView: translate(language, 'db.default.view'),
  };
};

export async function prepareImport(files: readonly File[]): Promise<Prepared> {
  if (files.length === 0) return { kind: 'empty' };
  const first = files[0];
  if (files.length === 1 && first && /\.json$/i.test(first.name)) {
    const parsed = parseDaftarFile(await first.text());
    if (!parsed.ok) return { kind: 'invalid', issues: parsed.issues };
    return { kind: 'daftar', bundle: parsed.bundle, prefs: parsed.prefs, removedUrls: parsed.removedUrls };
  }
  const virtual = await readFileList(files);
  if (virtual.length === 1 && virtual[0] && /\.csv$/i.test(virtual[0].path)) {
    const preview = csvPreview(new TextDecoder().decode(virtual[0].data));
    if (!preview) return { kind: 'empty' };
    const name = (virtual[0].path.split('/').pop() ?? 'table').replace(/\.csv$/i, '');
    return { kind: 'csv', preview, name };
  }
  const result = planFileImport(virtual, {
    now: Date.now(),
    makeId: newId,
    rootAfter: lastRootOrder(),
    names: names(),
    stripHtml: htmlToText,
  });
  return result.bundle.pages.length === 0 ? { kind: 'empty' } : { kind: 'files', result };
}

/** Counts shown in the review for a "merge" so the choice is informed. */
export async function previewMerge(bundle: Bundle): Promise<{ added: number; updated: number; skipped: number }> {
  const existing = new Map(Object.entries(useWorkspaceStore.getState().pages));
  const plan = planMerge(existing, new Set(await bundleRepo.assetIds()), bundle);
  return { added: plan.added, updated: plan.updated, skipped: plan.skipped };
}

export interface CommitOutcome {
  pages: number;
  databases: number;
  openId: ID | null;
}

/** Writes the prepared import in a single transaction. Throws if anything fails (nothing is kept). */
export async function commitImport(
  prepared: Prepared,
  mode: ConflictMode,
  csvColumns: readonly ColumnGuess[] = [],
  csvName = '',
): Promise<CommitOutcome> {
  const labels = names();
  let bundle: Bundle;
  let openId: ID | null = null;

  if (prepared.kind === 'daftar') {
    if (mode === 'merge') {
      const existing = new Map(Object.entries(useWorkspaceStore.getState().pages));
      bundle = planMerge(existing, new Set(await bundleRepo.assetIds()), prepared.bundle).write;
    } else {
      const wrapper: Page = {
        id: newId(), parentId: null, kind: 'page', title: `${labels.imported} ${new Date().toLocaleDateString(useSettingsStore.getState().language)}`,
        icon: '📥', cover: null, order: generateKeyBetween(lastRootOrder(), null), content: null, props: {},
        isFavorite: false, archivedAt: null, createdAt: Date.now(), updatedAt: Date.now(),
      };
      const copy = remapBundle(prepared.bundle, newId, wrapper.id);
      bundle = { ...copy, pages: [wrapper, ...copy.pages] };
      openId = wrapper.id;
    }
  } else if (prepared.kind === 'files') {
    bundle = prepared.result.bundle;
    openId = bundle.pages.find((p) => p.parentId === null)?.id ?? null;
  } else if (prepared.kind === 'csv') {
    const built = buildCsvDatabase(prepared.preview, csvColumns, {
      title: csvName || prepared.name, parentId: null, order: generateKeyBetween(lastRootOrder(), null),
      now: Date.now(), makeId: newId, viewName: labels.defaultView, untitled: labels.untitled,
    });
    bundle = built.bundle;
    openId = bundle.pages[0]?.id ?? null;
  } else {
    throw new Error('nothing to import');
  }

  await persistBundle(bundle);
  return {
    pages: bundle.pages.filter((p) => p.kind === 'page').length,
    databases: bundle.databases.length,
    openId,
  };
}
