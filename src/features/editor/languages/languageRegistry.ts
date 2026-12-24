import { Emitter } from '@/core/events';
import { createLogger } from '@/core/log';
import { basename, extname } from '@/platform/path';
import type { Disposable } from '@/platform/types';

const log = createLogger('languages');

export interface LanguageInfo {
  id: string;
  label: string;
  /** File name used to pick a sprite icon in `FileIcon`. */
  iconName: string;
}

/** Languages the editor can switch to by hand (status bar menu). */
export const LANGUAGES: readonly LanguageInfo[] = [
  { id: 'csharp', label: 'C#', iconName: 'a.cs' },
  { id: 'razor', label: 'Razor', iconName: 'a.razor' },
  { id: 'xaml', label: 'XAML', iconName: 'a.xaml' },
  { id: 'xml', label: 'XML', iconName: 'a.xml' },
  { id: 'msbuild', label: 'MSBuild', iconName: 'a.csproj' },
  { id: 'json', label: 'JSON', iconName: 'a.json' },
  { id: 'markdown', label: 'Markdown', iconName: 'a.md' },
  { id: 'yaml', label: 'YAML', iconName: 'a.yml' },
  { id: 'sln', label: 'Solution', iconName: 'a.sln' },
  { id: 'editorconfig', label: 'EditorConfig', iconName: '.editorconfig' },
  { id: 'gitignore', label: 'Ignore file', iconName: '.gitignore' },
  { id: 'ini', label: 'INI', iconName: 'a.ini' },
  { id: 'powershell', label: 'PowerShell', iconName: 'a.ps1' },
  { id: 'bat', label: 'Batch', iconName: 'a.bat' },
  { id: 'shell', label: 'Shell', iconName: 'a.sh' },
  { id: 'sql', label: 'SQL', iconName: 'a.sql' },
  { id: 'html', label: 'HTML', iconName: 'a.html' },
  { id: 'css', label: 'CSS', iconName: 'a.css' },
  { id: 'javascript', label: 'JavaScript', iconName: 'a.js' },
  { id: 'typescript', label: 'TypeScript', iconName: 'a.ts' },
  { id: 'dockerfile', label: 'Dockerfile', iconName: 'Dockerfile' },
  { id: 'plaintext', label: 'Plain text', iconName: 'a.txt' },
];

const BY_ID = new Map(LANGUAGES.map((l) => [l.id, l]));

const BY_EXT: Record<string, string> = {
  '.cs': 'csharp', '.csx': 'csharp', '.cake': 'csharp',
  '.razor': 'razor', '.cshtml': 'razor', '.vbhtml': 'razor',
  '.xml': 'xml', '.xaml': 'xaml', // .axaml (Avalonia) stays generic XML; the status bar shows a banner
  '.axaml': 'xml', '.csproj': 'msbuild', '.fsproj': 'msbuild', '.vbproj': 'msbuild', '.props': 'msbuild', '.projitems': 'msbuild',
  '.targets': 'msbuild', '.slnx': 'xml', '.config': 'xml', '.resx': 'xml', '.xsd': 'xml', '.xsl': 'xml', '.xslt': 'xml',
  '.svg': 'xml', '.nuspec': 'xml', '.ruleset': 'xml', '.manifest': 'xml', '.plist': 'xml', '.user': 'xml',
  '.sln': 'sln',
  '.json': 'json', '.jsonc': 'json', '.json5': 'json', '.webmanifest': 'json', '.code-workspace': 'json',
  '.md': 'markdown', '.markdown': 'markdown',
  '.yml': 'yaml', '.yaml': 'yaml',
  '.ini': 'ini', '.cfg': 'ini', '.conf': 'ini', '.properties': 'ini', '.editorconfig': 'editorconfig',
  '.gitignore': 'gitignore', '.dockerignore': 'gitignore',
  '.ps1': 'powershell', '.psm1': 'powershell', '.psd1': 'powershell',
  '.bat': 'bat', '.cmd': 'bat',
  '.sh': 'shell', '.bash': 'shell', '.zsh': 'shell',
  '.sql': 'sql',
  '.html': 'html', '.htm': 'html',
  '.css': 'css',
  '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript', '.jsx': 'javascript',
  '.ts': 'typescript', '.tsx': 'typescript', '.mts': 'typescript',
};

const BY_NAME: Record<string, string> = {
  '.editorconfig': 'editorconfig',
  '.gitignore': 'gitignore',
  '.gitattributes': 'gitignore',
  '.dockerignore': 'gitignore',
  dockerfile: 'dockerfile',
  'launchsettings.json': 'json',
  'nuget.config': 'xml',
  'directory.build.props': 'msbuild',
  'directory.build.targets': 'msbuild',
  'directory.packages.props': 'msbuild',
};

/* ------------------------------------------------------------------------------------------------------------
 * Dynamic part: languages contributed by plugins.
 *
 * Resolution order of `languageIdForPath`:
 *   1. the user's explicit association (`files.associations`),
 *   2. the built-in tables above (UNCHANGED behaviour: built-ins win over plugins),
 *   3. plugin file names, 4. plugin extensions (honouring `contentSniffer`), 5. plugin `firstLine` markers,
 *   6. `plaintext`.
 * Between plugins the first registration wins; the loser is reported by `listLanguageConflicts()` and logged.
 * ------------------------------------------------------------------------------------------------------------ */

export interface LanguageContribution {
  id: string;
  label?: string;
  iconName?: string;
  /** With the leading dot. */
  extensions?: readonly string[];
  filenames?: readonly string[];
  /** Plain substrings; the extension claim only applies when the first 4 KiB of the file contain one of them. */
  contentSniffer?: readonly string[];
  /** Plain substrings searched in the first line (shebangs, `#version`). */
  firstLine?: readonly string[];
  pluginId: string;
}

export interface LanguageConflict {
  key: string;
  winner: string;
  losers: string[];
}

/** First bytes inspected by sniffers. */
export const SNIFF_BYTES = 4096;

interface Registration extends LanguageContribution {
  seq: number;
}

const registrations: Registration[] = [];
let sequence = 0;
let associations: Record<string, string> = {};
let conflicts: LanguageConflict[] = [];
const changed = new Emitter<void>();

/** Fires whenever a plugin language appears/disappears or the user's associations change. */
export const onDidChangeLanguages = changed.event;

const lower = (list: readonly string[] | undefined): string[] => (list ?? []).map((x) => x.toLowerCase());

function recomputeConflicts(): void {
  const claims = new Map<string, string[]>();
  for (const r of registrations) {
    for (const key of [...lower(r.extensions), ...lower(r.filenames)]) {
      const owners = claims.get(key) ?? [];
      if (!owners.includes(r.pluginId)) owners.push(r.pluginId);
      claims.set(key, owners);
    }
  }
  const next: LanguageConflict[] = [];
  for (const [key, owners] of claims) {
    if (owners.length > 1 && !own(associations, key) && !(own(BY_EXT, key) || own(BY_NAME, key))) next.push({ key, winner: owners[0], losers: owners.slice(1) });
  }
  for (const c of next) {
    if (!conflicts.some((o) => o.key === c.key && o.winner === c.winner && o.losers.join() === c.losers.join())) {
      log.warn(`"${c.key}" is claimed by several plugins; "${c.winner}" (installed first) wins over ${c.losers.join(', ')}. Use files.associations to choose.`);
    }
  }
  conflicts = next;
}

/** Registers a plugin language. Disposing removes it again (open files are re-detected by the editor service). */
export function registerLanguage(contribution: LanguageContribution): Disposable {
  const entry: Registration = { ...contribution, seq: sequence++ };
  registrations.push(entry);
  recomputeConflicts();
  changed.fire();
  return {
    dispose() {
      const i = registrations.indexOf(entry);
      if (i < 0) return;
      registrations.splice(i, 1);
      recomputeConflicts();
      changed.fire();
    },
  };
}

/**
 * The user's `files.associations`: keys are file names (`Makefile.inc`), extensions (`.inc` or `*.inc`) compared
 * case-insensitively; values are language ids.
 */
export function setFileAssociations(map: Record<string, string> | undefined): void {
  const next: Record<string, string> = {};
  for (const [key, id] of Object.entries(map ?? {})) {
    if (typeof id === 'string' && id) next[key.toLowerCase().replace(/^\*(?=\.)/, '')] = id;
  }
  if (JSON.stringify(next) === JSON.stringify(associations)) return;
  associations = next;
  recomputeConflicts();
  changed.fire();
}

export function listLanguageConflicts(): readonly LanguageConflict[] {
  return conflicts;
}

/** Built-in languages followed by the ids only plugins provide (for the status-bar language menu). */
export function listLanguages(): LanguageInfo[] {
  const out: LanguageInfo[] = [...LANGUAGES];
  for (const r of registrations) {
    if (!BY_ID.has(r.id) && !out.some((l) => l.id === r.id)) out.push(languageInfo(r.id));
  }
  return out;
}

const isBinary = (text: string): boolean => text.slice(0, SNIFF_BYTES).includes('\u0000');

/** True when `text` (first 4 KiB only) contains one of the markers. Never run on binary data. */
export function sniffMatches(markers: readonly string[], text: string): boolean {
  if (isBinary(text)) return false;
  const head = text.slice(0, SNIFF_BYTES);
  return markers.some((m) => m !== '' && head.includes(m));
}

/** Own-property read: a file called `constructor` must not pick up `Object.prototype.constructor`. */
const own = (table: Record<string, string>, key: string): string | undefined => (Object.hasOwn(table, key) ? table[key] : undefined);

function builtinId(name: string): string | undefined {
  const byName = own(BY_NAME, name);
  if (byName) return byName;
  if (name.startsWith('dockerfile')) return 'dockerfile';
  return own(BY_EXT, extname(name));
}

function pluginId(name: string, content: string | undefined): string | undefined {
  const ext = extname(name);
  for (const r of registrations) if (lower(r.filenames).includes(name)) return r.id;
  for (const r of registrations) {
    if (!ext || !lower(r.extensions).includes(ext)) continue;
    if (!r.contentSniffer?.length) return r.id;
    if (content !== undefined && sniffMatches(r.contentSniffer, content)) return r.id;
  }
  if (content !== undefined && !isBinary(content)) {
    const first = content.slice(0, SNIFF_BYTES).split(/\r\n|\r|\n/, 1)[0] ?? '';
    for (const r of registrations) if (r.firstLine?.some((m) => m !== '' && first.includes(m))) return r.id;
  }
  return undefined;
}

export function isKnownLanguage(id: string): boolean {
  return BY_ID.has(id) || registrations.some((r) => r.id === id);
}

/**
 * Maps a path to a language id (filename first, then extension). `content` is optional: when given (the editor passes
 * the decoded text) sniffers and first-line markers can decide for ambiguous files.
 */
export function languageIdForPath(path: string, content?: string): string {
  const name = basename(path).toLowerCase();
  const ext = extname(name);
  const chosen = own(associations, name) ?? (ext ? own(associations, ext) : undefined);
  if (chosen && isKnownLanguage(chosen)) return chosen;
  return builtinId(name) ?? pluginId(name, content) ?? 'plaintext';
}

export function languageInfo(id: string): LanguageInfo {
  const builtin = BY_ID.get(id);
  if (builtin) return builtin;
  const r = registrations.find((x) => x.id === id);
  if (r) return { id, label: r.label ?? id, iconName: r.iconName ?? (r.extensions?.[0] ? `a${r.extensions[0]}` : 'a.txt') };
  return { id, label: id, iconName: 'a.txt' };
}

/** Test helper: forget every plugin registration and association. */
export function resetDynamicLanguagesForTests(): void {
  registrations.length = 0;
  associations = {};
  conflicts = [];
  sequence = 0;
}
