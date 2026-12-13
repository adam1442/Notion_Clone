import { z } from 'zod';
import { isDocNode, type DocNode } from '../editor/docTypes';
import { PROP_TYPES, type DatabaseMeta } from '../model/database';
import { isPage, parsePrefs } from '../model/schema';
import type { Asset, ID, Page, Prefs } from '../model/types';
import { base64ToBytes, bytesToBase64 } from './base64';
import { ALLOWED_IMAGE_TYPES } from './imageTypes';
import { sanitizeDoc } from './sanitize';
import type { SnapshotFile } from '../versions/types';

export { ALLOWED_IMAGE_TYPES, base64ToBytes, bytesToBase64 };

/**
 * The portable workspace format (`.daftar.json`) and the in-memory `Bundle` every importer produces.
 * Decisions (docs/adr/0007-search-and-io.md): one JSON file with assets inlined as base64 (simple, single
 * file, diff-able) — the Markdown export is the zip-with-assets variant; the envelope is validated with
 * zod and every record with a type guard, and an invalid file is rejected as a whole (nothing is written).
 */

export const FORMAT = 'daftar';
export const FORMAT_VERSION = 1;

export interface Bundle {
  pages: Page[];
  databases: DatabaseMeta[];
  assets: Asset[];
  /** Page version history (phase 6B), decoded. Optional: older files and most importers have none. */
  snapshots?: SnapshotFile[];
}

export const EMPTY_BUNDLE: Bundle = { pages: [], databases: [], assets: [] };


// ---- zod envelope ----

const AssetFileSchema = z.object({
  id: z.string().min(1),
  pageId: z.string(),
  name: z.string(),
  type: z.string(),
  size: z.number(),
  createdAt: z.number(),
  data: z.string(),
});

const EnvelopeSchema = z.object({
  format: z.literal(FORMAT),
  version: z.number().int().min(1),
  exportedAt: z.number(),
  app: z.object({ name: z.string(), version: z.string() }).optional(),
  prefs: z.unknown().optional(),
  pages: z.array(z.unknown()),
  databases: z.array(z.unknown()),
  assets: z.array(AssetFileSchema),
  snapshots: z.array(z.unknown()).optional(),
});

export type AssetFile = z.infer<typeof AssetFileSchema>;

export interface DaftarFile {
  format: typeof FORMAT;
  version: number;
  exportedAt: number;
  app: { name: string; version: string };
  prefs?: Partial<Prefs>;
  pages: Page[];
  databases: DatabaseMeta[];
  assets: AssetFile[];
  snapshots?: SnapshotFile[];
}

export type IssueCode =
  | 'invalidJson'
  | 'notDaftar'
  | 'newerVersion'
  | 'invalidPage'
  | 'invalidDatabase'
  | 'duplicateId'
  | 'invalidAsset'
  | 'unsafeAsset';

export interface Issue {
  code: IssueCode;
  detail: string;
}

export type ParseResult =
  | { ok: true; bundle: Bundle; prefs: Partial<Prefs>; removedUrls: number; dropped: number }
  | { ok: false; issues: Issue[] };

async function blobBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

// ---- guards ----

const VIEW_TYPES = new Set(['table', 'board', 'list']);
const PROP_TYPE_SET: ReadonlySet<string> = new Set(PROP_TYPES);

export function isDatabaseMeta(value: unknown): value is DatabaseMeta {
  if (typeof value !== 'object' || value === null) return false;
  const meta = value as Record<string, unknown>;
  if (typeof meta['pageId'] !== 'string') return false;
  const { properties, views } = meta;
  if (!Array.isArray(properties) || !Array.isArray(views)) return false;
  const propsOk = properties.every((p: unknown) => {
    if (typeof p !== 'object' || p === null) return false;
    const prop = p as Record<string, unknown>;
    return (
      typeof prop['id'] === 'string' &&
      typeof prop['name'] === 'string' &&
      typeof prop['type'] === 'string' &&
      PROP_TYPE_SET.has(prop['type'])
    );
  });
  const viewsOk = views.every((v: unknown) => {
    if (typeof v !== 'object' || v === null) return false;
    const view = v as Record<string, unknown>;
    return (
      typeof view['id'] === 'string' &&
      typeof view['name'] === 'string' &&
      typeof view['type'] === 'string' &&
      VIEW_TYPES.has(view['type']) &&
      Array.isArray(view['visibleProps']) &&
      Array.isArray(view['propOrder']) &&
      Array.isArray(view['sorts']) &&
      typeof view['filter'] === 'object' &&
      view['filter'] !== null
    );
  });
  return propsOk && viewsOk;
}

/** Fills the optional/legacy fields an older or hand-written file may lack. */
function normalizePage(page: Page): Page {
  return {
    ...page,
    icon: typeof page.icon === 'string' ? page.icon : null,
    cover: typeof page.cover === 'string' ? page.cover : null,
    content: page.content ?? null,
    props: typeof page.props === 'object' && page.props !== null ? page.props : {},
  };
}

/**
 * Re-parents pages whose parent is missing (or that sit in a cycle) to the root, so an imported or
 * merged tree can never contain an unreachable page.
 */
export function repairTree(pages: readonly Page[], known: ReadonlySet<ID> = new Set()): Page[] {
  const ids = new Set<ID>([...known, ...pages.map((p) => p.id)]);
  const byId = new Map(pages.map((p) => [p.id, p]));
  const inCycle = (page: Page): boolean => {
    const seen = new Set<ID>([page.id]);
    let cursor = page.parentId;
    while (cursor !== null) {
      if (seen.has(cursor)) return true;
      seen.add(cursor);
      cursor = byId.get(cursor)?.parentId ?? null;
    }
    return false;
  };
  return pages.map((page) =>
    page.parentId !== null && (!ids.has(page.parentId) || inCycle(page)) ? { ...page, parentId: null } : page,
  );
}

const SNAPSHOT_KINDS = new Set(['auto', 'manual', 'restore']);

export function isSnapshotFile(value: unknown): value is SnapshotFile {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Record<string, unknown>;
  return (
    typeof s['id'] === 'string' &&
    typeof s['pageId'] === 'string' &&
    typeof s['createdAt'] === 'number' &&
    typeof s['kind'] === 'string' &&
    SNAPSHOT_KINDS.has(s['kind']) &&
    typeof s['label'] === 'string' &&
    typeof s['title'] === 'string' &&
    'content' in s
  );
}

// ---- export ----

export interface ExportInput extends Bundle {
  prefs?: Partial<Prefs>;
  now: number;
  appVersion: string;
}

export async function buildDaftarFile(input: ExportInput): Promise<DaftarFile> {
  const assets: AssetFile[] = [];
  for (const asset of input.assets) {
    assets.push({
      id: asset.id,
      pageId: asset.pageId,
      name: asset.name,
      type: asset.type,
      size: asset.size,
      createdAt: asset.createdAt,
      data: bytesToBase64(await blobBytes(asset.blob)),
    });
  }
  return {
    format: FORMAT,
    version: FORMAT_VERSION,
    exportedAt: input.now,
    app: { name: 'Daftar', version: input.appVersion },
    ...(input.prefs ? { prefs: input.prefs } : {}),
    pages: input.pages,
    databases: input.databases,
    assets,
    ...(input.snapshots && input.snapshots.length > 0 ? { snapshots: input.snapshots } : {}),
  };
}

// ---- import ----

/**
 * Validates and converts the text of a `.daftar.json` into a Bundle. Pure; never throws. Invalid
 * records are *errors* (the import is all-or-nothing), except harmless leftovers that are repaired.
 */
export function parseDaftarFile(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, issues: [{ code: 'invalidJson', detail: error instanceof Error ? error.message : '' }] };
  }
  if (typeof raw === 'object' && raw !== null && (raw as { format?: unknown }).format !== FORMAT) {
    return { ok: false, issues: [{ code: 'notDaftar', detail: '' }] };
  }
  const envelope = EnvelopeSchema.safeParse(raw);
  if (!envelope.success) {
    const first = envelope.error.issues[0];
    return {
      ok: false,
      issues: [{ code: 'notDaftar', detail: first ? `${first.path.join('.')}: ${first.message}` : '' }],
    };
  }
  const file = envelope.data;
  if (file.version > FORMAT_VERSION) {
    return { ok: false, issues: [{ code: 'newerVersion', detail: String(file.version) }] };
  }

  const issues: Issue[] = [];
  const ids = new Set<ID>();
  let removedUrls = 0;
  const pages: Page[] = [];
  file.pages.forEach((value, index) => {
    if (!isPage(value)) {
      if (issues.length < 8) issues.push({ code: 'invalidPage', detail: `pages[${index}]` });
      return;
    }
    if (ids.has(value.id)) {
      if (issues.length < 8) issues.push({ code: 'duplicateId', detail: value.id });
      return;
    }
    ids.add(value.id);
    const page = normalizePage(value);
    const cleaned = sanitizeDoc(page.content);
    removedUrls += cleaned.removed;
    pages.push({ ...page, content: page.content === null ? null : cleaned.doc });
  });
  const databases: DatabaseMeta[] = [];
  file.databases.forEach((value, index) => {
    if (!isDatabaseMeta(value)) {
      if (issues.length < 8) issues.push({ code: 'invalidDatabase', detail: `databases[${index}]` });
      return;
    }
    if (ids.has(value.pageId)) databases.push(value);
  });
  const assets: Asset[] = [];
  for (const entry of file.assets) {
    if (!ALLOWED_IMAGE_TYPES.has(entry.type)) {
      if (issues.length < 8) issues.push({ code: 'unsafeAsset', detail: entry.name });
      continue;
    }
    try {
      const bytes = base64ToBytes(entry.data);
      assets.push({
        id: entry.id,
        pageId: entry.pageId,
        name: entry.name,
        type: entry.type,
        size: bytes.length,
        createdAt: entry.createdAt,
        blob: new Blob([bytes], { type: entry.type }),
      });
    } catch {
      if (issues.length < 8) issues.push({ code: 'invalidAsset', detail: entry.name });
    }
  }
  if (issues.length > 0) return { ok: false, issues };
  // History of pages that did not survive validation is dropped; a malformed snapshot never fails an import.
  const snapshots = (file.snapshots ?? []).filter(isSnapshotFile).filter((s) => ids.has(s.pageId)).map((s) => ({
    ...s,
    content: sanitizeDoc(s.content).doc,
  }));
  return {
    ok: true,
    bundle: { pages: repairTree(pages), databases, assets, ...(snapshots.length > 0 ? { snapshots } : {}) },
    prefs: parsePrefs(file.prefs),
    removedUrls,
    dropped: 0,
  };
}

// ---- id remapping ("import as a copy") ----

function remapDoc(node: DocNode, ids: ReadonlyMap<ID, ID>): DocNode {
  const next: DocNode = { ...node };
  if (node.attrs) {
    const attrs: Record<string, unknown> = { ...node.attrs };
    for (const key of ['assetId', 'pageId', 'databaseId'] as const) {
      const value = attrs[key];
      if (typeof value === 'string') attrs[key] = ids.get(value) ?? value;
    }
    next.attrs = attrs;
  }
  if (node.content) next.content = node.content.map((child) => remapDoc(child, ids));
  return next;
}

function remapCover(cover: string | null, ids: ReadonlyMap<ID, ID>): string | null {
  if (cover?.startsWith('asset:')) return `asset:${ids.get(cover.slice(6)) ?? cover.slice(6)}`;
  return cover;
}

/**
 * Gives every record a fresh id (pages, assets) and rewrites every reference to them (parent ids,
 * mentions, embedded databases, images, covers, database meta ids). Root pages are attached to
 * `wrapperId` when one is given. The result cannot collide with anything already stored.
 */
export function remapBundle(bundle: Bundle, makeId: () => ID, wrapperId: ID | null = null): Bundle {
  const ids = new Map<ID, ID>();
  for (const page of bundle.pages) ids.set(page.id, makeId());
  for (const asset of bundle.assets) ids.set(asset.id, makeId());
  const mapped = (id: ID): ID => ids.get(id) ?? id;
  return {
    pages: bundle.pages.map((page) => ({
      ...page,
      id: mapped(page.id),
      parentId: page.parentId === null ? wrapperId : mapped(page.parentId),
      cover: remapCover(page.cover, ids),
      content: isDocNode(page.content) ? remapDoc(page.content, ids) : page.content,
    })),
    databases: bundle.databases.map((meta) => ({ ...meta, pageId: mapped(meta.pageId) })),
    assets: bundle.assets.map((asset) => ({ ...asset, id: mapped(asset.id), pageId: mapped(asset.pageId) })),
    ...(bundle.snapshots
      ? {
          snapshots: bundle.snapshots.map((s) => ({
            ...s,
            id: makeId(),
            pageId: mapped(s.pageId),
            content: isDocNode(s.content) ? remapDoc(s.content, ids) : s.content,
          })),
        }
      : {}),
  };
}

// ---- merge ----

export interface MergePlan {
  write: Bundle;
  added: number;
  updated: number;
  skipped: number;
}

/**
 * "Merge" keeps ids: a record that does not exist is added; one that exists is replaced only when the
 * incoming copy is *newer* (`updatedAt`), otherwise the local one is kept. Assets are immutable, so an
 * existing id is skipped. Pages whose parent is unknown after the merge are moved to the root.
 */
export function planMerge(existing: ReadonlyMap<ID, Page>, existingAssets: ReadonlySet<ID>, incoming: Bundle): MergePlan {
  let added = 0;
  let updated = 0;
  let skipped = 0;
  const pages: Page[] = [];
  const written = new Set<ID>();
  for (const page of incoming.pages) {
    const current = existing.get(page.id);
    if (!current) {
      added += 1;
    } else if (page.updatedAt > current.updatedAt) {
      updated += 1;
    } else {
      skipped += 1;
      continue;
    }
    pages.push(page);
    written.add(page.id);
  }
  const known = new Set<ID>([...existing.keys()]);
  return {
    write: {
      pages: repairTree(pages, known),
      databases: incoming.databases.filter((meta) => written.has(meta.pageId)),
      assets: incoming.assets.filter((asset) => !existingAssets.has(asset.id)),
      ...(incoming.snapshots ? { snapshots: incoming.snapshots.filter((s) => written.has(s.pageId)) } : {}),
    },
    added,
    updated,
    skipped,
  };
}
