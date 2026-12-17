/**
 * Automatic namespace calculation (pure parts). Algorithm — documented in docs/PROJECT_SYSTEM.md:
 *  1. root namespace = RootNamespace → AssemblyName → project file name (each sanitized, dots kept).
 *  2. append the folder path relative to the project directory, skipping `bin`/`obj` at any depth and a top-level `Properties` folder.
 *  3. every folder segment is sanitized into a valid C# identifier: invalid chars (space, `-`, `.`, …) → `_`,
 *     a leading digit gets a `_` prefix, reserved keywords get an `@` prefix (`class` → `@class`), Unicode letters
 *     (Persian!) and ZWNJ are kept, result is NFC-normalized.
 */
import { relative } from '@/platform/path';
import { supportsFileScopedNamespaces } from './tfm';

export const CS_RESERVED_KEYWORDS: ReadonlySet<string> = new Set(
  ('abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using virtual void volatile while').split(' '),
);

const ID_PART = /[\p{L}\p{Nl}\p{Nd}\p{Mn}\p{Mc}\p{Pc}\p{Cf}]/u;
const ID_START = /[\p{L}\p{Nl}_]/u;

/** Folder names that never contribute a namespace segment. */
export const NAMESPACE_IGNORED_FOLDERS: ReadonlySet<string> = new Set(['bin', 'obj']);

export function isValidIdentifier(s: string): boolean {
  if (!s || CS_RESERVED_KEYWORDS.has(s)) return false;
  const chars = Array.from(s.normalize('NFC'));
  return ID_START.test(chars[0]) && chars.every((c) => ID_PART.test(c));
}

export function sanitizeIdentifier(segment: string): string {
  const chars = Array.from(segment.normalize('NFC')).map((c) => (ID_PART.test(c) ? c : '_'));
  let s = chars.join('');
  if (s === '') return '_';
  if (!ID_START.test(Array.from(s)[0])) s = `_${s}`;
  return CS_RESERVED_KEYWORDS.has(s) ? `@${s}` : s;
}

/** Sanitizes a dotted namespace, keeping the dots. */
export function sanitizeNamespace(ns: string): string {
  const parts = ns.split('.').filter((p) => p.length > 0);
  return parts.length === 0 ? '_' : parts.map(sanitizeIdentifier).join('.');
}

/** Folder segments (raw) between the project dir and `targetDir`, with ignored folders removed. */
export function folderSegments(projectDir: string, targetDir: string): string[] {
  const rel = relative(projectDir, targetDir);
  if (!rel || rel === '.' || rel.startsWith('..')) return [];
  return rel.split('/').filter((seg, i) => {
    if (!seg || seg === '.') return false;
    const l = seg.toLowerCase();
    if (NAMESPACE_IGNORED_FOLDERS.has(l)) return false;
    return !(i === 0 && l === 'properties');
  });
}

export function composeNamespace(rootNamespace: string, segments: readonly string[]): string {
  const root = sanitizeNamespace(rootNamespace);
  return [root, ...segments.map(sanitizeIdentifier)].join('.');
}

export function namespaceForDir(opts: { projectDir: string; rootNamespace: string; targetDir: string }): string {
  return composeNamespace(opts.rootNamespace, folderSegments(opts.projectDir, opts.targetDir));
}

export type NamespaceStyle = 'file-scoped' | 'block-scoped';

/** `.editorconfig` csharp_style_namespace_declarations wins; else TFM ≥ net6 (all targets) and LangVersion ≥ 10. */
export function decideNamespaceStyle(editorConfigValue: string | undefined, tfms: readonly string[], langVersion?: string): NamespaceStyle {
  const v = (editorConfigValue ?? '').trim().toLowerCase();
  if (v.startsWith('file_scoped')) return 'file-scoped';
  if (v.startsWith('block_scoped')) return 'block-scoped';
  return supportsFileScopedNamespaces(tfms, langVersion) ? 'file-scoped' : 'block-scoped';
}

const SDK_IMPLICIT = ['System', 'System.Collections.Generic', 'System.IO', 'System.Linq', 'System.Net.Http', 'System.Threading', 'System.Threading.Tasks'];
const WEB_IMPLICIT = ['System.Net.Http.Json', 'Microsoft.AspNetCore.Builder', 'Microsoft.AspNetCore.Hosting', 'Microsoft.AspNetCore.Http', 'Microsoft.AspNetCore.Routing', 'Microsoft.Extensions.Configuration', 'Microsoft.Extensions.DependencyInjection', 'Microsoft.Extensions.Hosting', 'Microsoft.Extensions.Logging'];
const WORKER_IMPLICIT = ['Microsoft.Extensions.Configuration', 'Microsoft.Extensions.DependencyInjection', 'Microsoft.Extensions.Hosting', 'Microsoft.Extensions.Logging'];

/** Namespaces the SDK imports implicitly (ImplicitUsings=enable) plus `<Using Include>` items. */
export function implicitUsingsFor(p: { sdk?: string; implicitUsings: boolean; usings: readonly string[] }): Set<string> {
  const out = new Set<string>(p.usings);
  if (!p.implicitUsings) return out;
  const sdk = (p.sdk ?? 'Microsoft.NET.Sdk').toLowerCase();
  for (const n of SDK_IMPLICIT) out.add(n);
  if (sdk.endsWith('.web')) for (const n of WEB_IMPLICIT) out.add(n);
  if (sdk.endsWith('.worker')) for (const n of WORKER_IMPLICIT) out.add(n);
  return out;
}
