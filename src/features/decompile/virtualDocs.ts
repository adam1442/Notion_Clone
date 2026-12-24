import { isUnder, normalize, normalizeKey } from '@/platform/path';
import { cacheRootSync } from './cache';
import { isGeneratedPath } from '@/features/generated/patterns';
import { getSetting } from '@/features/settings/api';

/**
 * Read-only “virtual” documents. Editor tabs are path based (DECISIONS: Agent 27), so a virtual document
 * (`kk-metadata://…` URI) is materialised as a file in `<data>/cache/decompiled` and marked read-only here;
 * `documents.ts` asks `isVirtualReadOnly(path)` when it opens a model.
 */

export interface VirtualMeta {
  path: string;
  title: string;
  origin: 'server' | 'ilspy' | 'shader';
  /** Assembly the text came from (ILSpy origin). */
  assembly?: string;
  typeName?: string;
  /** Original language-server URI (`csharp:/…`) for server documents. */
  sourceUri?: string;
}

const metas = new Map<string, VirtualMeta>();

export function registerVirtualMeta(m: VirtualMeta): void {
  if (metas.size > 300) metas.delete(metas.keys().next().value as string);
  metas.set(normalizeKey(m.path), m);
}
export const getVirtualMeta = (path: string): VirtualMeta | undefined => metas.get(normalizeKey(path));

/** Files materialised by the ILSpy fallback / server metadata (not sent to the language server: no diagnostics noise). */
export function isDecompiledCachePath(path: string): boolean {
  const root = cacheRootSync();
  return !!root && isUnder(root, path);
}

export function isVirtualReadOnly(path: string): boolean {
  if (isGeneratedPath(path) && getSetting<boolean>('generated.readOnly') !== false) return true;
  if (metas.has(normalizeKey(path))) return true;
  const root = cacheRootSync();
  if (root && isUnder(root, path)) return true;
  // Roslyn "metadata as source" temp files.
  return /\/MetadataAsSource\//i.test(normalize(path));
}

/** 1-based line of the member (or the type declaration) inside decompiled text. */
export function findMemberLine(text: string, member?: string, typeName?: string): number {
  const lines = text.split(/\r?\n/);
  const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (member) {
    const re = new RegExp(`(^|[\\s.])${esc(member)}\\s*(<[^>]*>)?\\s*(\\(|\\{|=|;|$)`);
    const decl = new RegExp(`\\b(class|struct|interface|enum|delegate|record)\\s+${esc(member)}\\b`);
    for (let i = 0; i < lines.length; i++) if (decl.test(lines[i])) return i + 1;
    for (let i = 0; i < lines.length; i++) if (re.test(lines[i]) && /\b(public|protected|internal|private|static|override|virtual|abstract)\b/.test(lines[i])) return i + 1;
    for (let i = 0; i < lines.length; i++) if (lines[i].includes(member)) return i + 1;
  }
  if (typeName) {
    const short = typeName.split('.').pop()?.replace(/`\d+$/, '') ?? typeName;
    const decl = new RegExp(`\\b(class|struct|interface|enum|delegate|record)\\s+${esc(short)}\\b`);
    for (let i = 0; i < lines.length; i++) if (decl.test(lines[i])) return i + 1;
  }
  return 1;
}

/** Marks `meta.path` read-only and opens it in a tab, scrolled to `member` when given. */
export async function openVirtualDoc(meta: VirtualMeta, o: { text?: string; member?: string; line?: number } = {}): Promise<void> {
  registerVirtualMeta(meta);
  let line = o.line;
  if (!line && (o.member || meta.typeName) && o.text) line = findMemberLine(o.text, o.member, meta.typeName);
  const { EditorService } = await import('@/features/editor/service/EditorService');
  await EditorService.openFile(meta.path, { line: line && line > 1 ? line : undefined, column: 1 });
}
