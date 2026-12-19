import type { ProjectModel } from '@/features/project/types';

export interface PublishProfile {
  name: string;
  configuration: string;
  /** '' = project default (only valid for single-target projects). */
  targetFramework: string;
  /** '' = portable (no RuntimeIdentifier). */
  runtimeIdentifier: string;
  selfContained: boolean;
  singleFile: boolean;
  nativeLibsExtract: boolean;
  compressSingleFile: boolean;
  readyToRun: boolean;
  trimmed: boolean;
  trimMode: '' | 'partial' | 'full';
  invariantGlobalization: boolean;
  stripPdb: boolean;
  /** `en;fa` — empty keeps every satellite language. */
  satelliteLanguages: string;
  /** Relative to the project folder, Windows separators (as in .pubxml). */
  publishDir: string;
  cleanOutput: boolean;
  /** One project-relative path per line, copied into the output after publishing. */
  extraFiles: string;
  version: string;
  zipAfter: boolean;
}

export const RIDS = ['win-x64', 'win-x86', 'win-arm64'] as const;
export const CONFIGS = ['Release', 'Debug'] as const;

export function defaultPublishDir(p: Pick<PublishProfile, 'configuration' | 'targetFramework' | 'runtimeIdentifier'>, project?: ProjectModel): string {
  const tfm = p.targetFramework || project?.targetFrameworks[0] || 'net8.0';
  return `bin\\${p.configuration || 'Release'}\\${tfm}\\${p.runtimeIdentifier ? `${p.runtimeIdentifier}\\` : ''}publish\\`;
}

export function newProfile(name: string, project?: ProjectModel): PublishProfile {
  const base: PublishProfile = {
    name, configuration: 'Release', targetFramework: project && project.targetFrameworks.length > 1 ? project.targetFrameworks[0] : '', runtimeIdentifier: '',
    selfContained: false, singleFile: false, nativeLibsExtract: false, compressSingleFile: false, readyToRun: false, trimmed: false, trimMode: '',
    invariantGlobalization: false, stripPdb: false, satelliteLanguages: '', publishDir: '', cleanOutput: true, extraFiles: '', version: '', zipAfter: false,
  };
  return { ...base, publishDir: defaultPublishDir(base, project) };
}

/** WPF / WinForms: the .NET SDK does not support trimming for them (NETSDK1168 / NETSDK1175). */
export function isDesktopUi(project?: ProjectModel): boolean {
  if (!project) return false;
  const p = project.properties;
  return project.kind === 'wpf' || project.kind === 'winforms' || /^true$/i.test(p.UseWPF ?? '') || /^true$/i.test(p.UseWindowsForms ?? '');
}

export interface Preset { id: string; title: string; summary: string; size: string; caveats: string[]; apply(p: PublishProfile): PublishProfile }

const reset = (p: PublishProfile): PublishProfile => ({ ...p, selfContained: false, singleFile: false, nativeLibsExtract: false, compressSingleFile: false, readyToRun: false, trimmed: false, trimMode: '', zipAfter: false });
const withDir = (p: PublishProfile): PublishProfile => ({ ...p, publishDir: defaultPublishDir(p) });

export const PRESETS: Preset[] = [
  {
    id: 'fdd', title: 'Framework-dependent (smallest)',
    summary: 'Only your app and its NuGet packages. The user must have the matching .NET (Desktop) Runtime installed.',
    size: 'Typically well under 10 MB for a WPF/WinForms app without large packages (often 0.1–5 MB).',
    caveats: ['Fails to start on a PC without the right .NET Desktop Runtime (it shows a download prompt).', 'Easiest to update; best for machines you control.'],
    apply: (p) => withDir({ ...reset(p), runtimeIdentifier: '' }),
  },
  {
    id: 'sc-folder', title: 'Self-contained folder (win-x64)',
    summary: 'Your app plus the whole .NET runtime in one folder. Runs on a clean Windows 10 x64 PC.',
    size: 'Roughly 70 MB (console) to 150+ MB (WPF/WinForms) uncompressed — indicative only; the real size is measured after publishing.',
    caveats: ['Hundreds of files; satellite language folders add clutter — set SatelliteResourceLanguages (e.g. en;fa).', 'You must re-publish to ship runtime security updates.'],
    apply: (p) => withDir({ ...reset(p), runtimeIdentifier: p.runtimeIdentifier || 'win-x64', selfContained: true }),
  },
  {
    id: 'single', title: 'Single-file self-contained',
    summary: 'One .exe with the runtime bundled (managed code compressed). Easy to hand out.',
    size: 'Often 40–80 MB with compression for WPF/WinForms (indicative).',
    caveats: ['WPF/WinForms need native libraries: with “extract native libraries” on, the first start unpacks them to a temp folder (slower first launch).', 'Antivirus tools sometimes flag packed single-file executables; sign the exe if you distribute widely.'],
    apply: (p) => withDir({ ...reset(p), runtimeIdentifier: p.runtimeIdentifier || 'win-x64', selfContained: true, singleFile: true, nativeLibsExtract: true, compressSingleFile: true }),
  },
  {
    id: 'single-r2r', title: 'Single-file ReadyToRun',
    summary: 'Single file with precompiled native code: faster cold start, larger exe.',
    size: 'Typically 20–60 % larger than the plain single-file exe (indicative).',
    caveats: ['Needs a RuntimeIdentifier and the runtime pack (download on first restore).', 'Trimming is not available for WPF/WinForms, so the size cannot be reduced that way.'],
    apply: (p) => withDir({ ...reset(p), runtimeIdentifier: p.runtimeIdentifier || 'win-x64', selfContained: true, singleFile: true, nativeLibsExtract: true, compressSingleFile: false, readyToRun: true }),
  },
  {
    id: 'zip', title: 'Portable zip',
    summary: 'A self-contained folder compressed to a .zip next to the output — unzip and run, no installer.',
    size: 'A zip is usually 35–45 % of the folder size.',
    caveats: ['The zip is created with PowerShell Compress-Archive after a successful publish.', 'Users must unzip before running (running from inside the zip fails).'],
    apply: (p) => withDir({ ...reset(p), runtimeIdentifier: p.runtimeIdentifier || 'win-x64', selfContained: true, zipAfter: true }),
  },
];

export const presetById = (id: string): Preset | undefined => PRESETS.find((p) => p.id === id);
export const PROFILE_NAME_RE = /^[\p{L}\p{Nd} _.-]{1,60}$/u;
