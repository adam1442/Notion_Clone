import type { ProjectModel } from '@/features/project/types';
import { isDesktopUi, type PublishProfile } from './model';

export interface Hint { level: 'error' | 'warning' | 'info'; text: string }

/**
 * Pre-publish checks. Messages quote the SDK error ids from the .NET SDK documentation; they have NOT been
 * verified against every SDK version on a real machine (see docs/PUBLISH.md).
 */
export function validateProfile(p: PublishProfile, project: ProjectModel | undefined, o: { autoRestore: boolean; projectCultures?: readonly string[] } = { autoRestore: true }): Hint[] {
  const h: Hint[] = [];
  const add = (level: Hint['level'], text: string): void => void h.push({ level, text });
  const desktop = isDesktopUi(project);
  const rid = p.runtimeIdentifier;
  if (project && project.targetFrameworks.length > 1 && !p.targetFramework) add('error', 'This project multi-targets: choose a TargetFramework (the Publish target fails with NETSDK1129 otherwise).');
  if (!p.publishDir.trim()) add('error', 'Choose an output folder.');
  if (p.selfContained && !rid) add('error', 'Self-contained needs a RuntimeIdentifier (NETSDK1031). Pick win-x64, win-x86 or win-arm64.');
  if (p.readyToRun && !rid) add('error', 'ReadyToRun needs a RuntimeIdentifier.');
  if (p.singleFile && !rid) add('warning', 'Single-file publishing needs a RuntimeIdentifier on older SDKs (.NET 6/7); newer SDKs may infer it. Set one to be safe.');
  if (p.compressSingleFile && !p.selfContained) add('error', 'Compression inside a single file only works for self-contained apps (NETSDK1176).');
  if (p.trimmed && !p.selfContained) add('error', 'Trimming only works for self-contained apps (NETSDK1102).');
  if (p.trimmed && desktop) add('error', 'Trimming is not supported for WPF and WinForms apps: the .NET SDK reports NETSDK1168 (WPF) / NETSDK1175 (WinForms) and the result can crash at runtime (reflection, XAML, designers). Turn trimming off; use SatelliteResourceLanguages and compression to save space.');
  if (p.nativeLibsExtract && !p.singleFile) add('info', '“Include native libraries” only matters together with single-file.');
  if (p.singleFile && desktop && !p.nativeLibsExtract) add('warning', 'WPF/WinForms single-file: without IncludeNativeLibrariesForSelfExtract the native libraries (PresentationNative, wpfgfx, …) stay next to the exe, so it is not truly one file.');
  if (p.singleFile && desktop && p.nativeLibsExtract) add('info', 'The first launch extracts native libraries to a temp folder (a few seconds); later starts reuse them.');
  if (p.invariantGlobalization) add('warning', 'InvariantGlobalization disables culture data. Apps that switch to fa-IR/en-US at runtime (or format Persian dates/numbers per culture) can throw CultureNotFoundException or format incorrectly.');
  const sl = p.satelliteLanguages.split(/[;,]/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const missing = (o.projectCultures ?? []).filter((c) => sl.length > 0 && !sl.includes(c.toLowerCase()) && !sl.includes(c.split('-')[0].toLowerCase()));
  if (missing.length) add('warning', `SatelliteResourceLanguages does not list ${missing.join(', ')} — those translations of your own resx files would be dropped.`);
  if (!sl.length && p.selfContained) add('info', 'Tip: SatelliteResourceLanguages=en;fa drops dozens of language folders from dependencies (WPF, community packages).');
  if (rid && !p.singleFile && p.selfContained && desktop) add('info', 'A self-contained WPF/WinForms folder contains hundreds of files; consider single-file or zip for distribution.');
  if (rid) add('info', o.autoRestore ? `RuntimeIdentifier needs a matching restore: Kekenik runs “dotnet restore -r ${rid}” first (publish.autoRestore).` : `RuntimeIdentifier ${rid} requires “dotnet restore -r ${rid}” before publishing; automatic restore is off.`);
  if (p.configuration.toLowerCase() === 'debug') add('warning', 'Debug configuration is not meant for distribution (slower, larger, extra checks).');
  if (p.cleanOutput && /^(\.\\?|\.\/)?$/.test(p.publishDir.trim())) add('error', 'Refusing to clean the project folder: choose a dedicated output folder.');
  return h;
}

export const hasErrors = (h: readonly Hint[]): boolean => h.some((x) => x.level === 'error');
