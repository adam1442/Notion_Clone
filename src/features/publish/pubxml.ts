import { MsbuildXmlEditor } from '@/features/project/msbuildxml/editor';
import { defaultPublishDir, newProfile, type PublishProfile } from './model';
import type { ProjectModel } from '@/features/project/types';

/**
 * .pubxml ⇄ PublishProfile. Standard MSBuild properties are used wherever they exist, so the file works with
 * `dotnet publish -p:PublishProfile=<name>` and Visual Studio. Kekenik-only values use `Kk*` properties (ignored by MSBuild).
 */
const bool = (v: string | undefined): boolean => /^true$/i.test((v ?? '').trim());

export function readProfile(name: string, text: string, project?: ProjectModel): PublishProfile {
  const ed = new MsbuildXmlEditor(text);
  const g = (k: string): string | undefined => ed.getProperty(k);
  const base = newProfile(name, project);
  const dt = (g('DebugType') ?? '').toLowerCase();
  const tm = (g('TrimMode') ?? '').toLowerCase();
  const p: PublishProfile = {
    ...base,
    configuration: g('Configuration') ?? base.configuration,
    targetFramework: g('TargetFramework') ?? '',
    runtimeIdentifier: g('RuntimeIdentifier') ?? '',
    selfContained: bool(g('SelfContained')),
    singleFile: bool(g('PublishSingleFile')),
    nativeLibsExtract: bool(g('IncludeNativeLibrariesForSelfExtract')),
    compressSingleFile: bool(g('EnableCompressionInSingleFile')),
    readyToRun: bool(g('PublishReadyToRun')),
    trimmed: bool(g('PublishTrimmed')),
    trimMode: tm === 'partial' || tm === 'full' ? tm : '',
    invariantGlobalization: bool(g('InvariantGlobalization')),
    stripPdb: dt === 'none' && /^false$/i.test(g('DebugSymbols') ?? 'false'),
    satelliteLanguages: g('SatelliteResourceLanguages') ?? '',
    publishDir: g('PublishDir') ?? '',
    cleanOutput: bool(g('DeleteExistingFiles')),
    extraFiles: (g('KkExtraFiles') ?? '').split(';').map((s) => s.trim()).filter(Boolean).join('\n'),
    version: g('KkVersion') ?? '',
    zipAfter: bool(g('KkZipAfter')),
  };
  if (!p.publishDir) p.publishDir = defaultPublishDir(p, project);
  return p;
}

type Kv = [string, string | null];
const b = (v: boolean): string => (v ? 'true' : 'false');

export function profileProps(p: PublishProfile): Kv[] {
  const single = p.singleFile;
  return [
    ['Configuration', p.configuration || 'Release'],
    ['Platform', 'Any CPU'],
    ['PublishDir', p.publishDir || null],
    ['PublishProtocol', 'FileSystem'],
    ['_TargetId', 'Folder'],
    ['TargetFramework', p.targetFramework || null],
    ['RuntimeIdentifier', p.runtimeIdentifier || null],
    ['SelfContained', b(p.selfContained)],
    ['PublishSingleFile', b(single)],
    ['IncludeNativeLibrariesForSelfExtract', single && p.nativeLibsExtract ? 'true' : null],
    ['EnableCompressionInSingleFile', single && p.compressSingleFile ? 'true' : null],
    ['PublishReadyToRun', b(p.readyToRun)],
    ['PublishTrimmed', b(p.trimmed)],
    ['TrimMode', p.trimmed && p.trimMode ? p.trimMode : null],
    ['InvariantGlobalization', p.invariantGlobalization ? 'true' : null],
    ['DebugType', p.stripPdb ? 'none' : null],
    ['DebugSymbols', p.stripPdb ? 'false' : null],
    ['SatelliteResourceLanguages', p.satelliteLanguages.trim() || null],
    ['DeleteExistingFiles', p.cleanOutput ? 'true' : null],
    ['KkExtraFiles', p.extraFiles.split(/\r?\n|;/).map((s) => s.trim()).filter(Boolean).join(';') || null],
    ['KkVersion', p.version.trim() || null],
    ['KkZipAfter', p.zipAfter ? 'true' : null],
  ];
}

export const PUBXML_TEMPLATE = '<?xml version="1.0" encoding="utf-8"?>\r\n<!-- https://go.microsoft.com/fwlink/?LinkID=208121. -->\r\n<Project>\r\n  <PropertyGroup>\r\n  </PropertyGroup>\r\n</Project>\r\n';

/** Applies the profile to existing text (format-preserving) or to the standard skeleton. Returns the new text or an error. */
export function writeProfileText(existing: string | null, p: PublishProfile): { text: string; error?: string } {
  const ed = new MsbuildXmlEditor(existing ?? PUBXML_TEMPLATE);
  if (!ed.root) return { text: existing ?? '', error: 'The existing .pubxml is not a valid MSBuild file.' };
  for (const [k, v] of profileProps(p)) {
    const r = v === null ? ed.removeProperty(k) : ed.setProperty(k, v);
    if (!r.ok) return { text: existing ?? '', error: r.error ?? `Could not write ${k}` };
  }
  return { text: ed.text };
}

/** Properties passed explicitly when the run is not backed by a saved profile (`dotnet publish -p:…`). */
export function explicitArgs(p: PublishProfile): string[] {
  const out: string[] = [];
  for (const [k, v] of profileProps(p)) {
    if (v === null || k === 'Platform' || k === 'PublishProtocol' || k === '_TargetId' || k.startsWith('Kk') || k === 'Configuration' || k === 'TargetFramework' || k === 'RuntimeIdentifier' || k === 'SelfContained') continue;
    out.push(`-p:${k}=${k === 'SatelliteResourceLanguages' ? `"${v}"` : v}`);
  }
  return out;
}
