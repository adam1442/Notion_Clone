/** Declarative definition of the Project Properties pages; the forms are generated from these. */
export type FieldKind = 'bool' | 'enum' | 'text' | 'path' | 'chips' | 'tfms';

export interface FieldDef {
  /** MSBuild property name (or `@tfms` for the TargetFramework(s) pair). */
  prop: string;
  label: string;
  kind: FieldKind;
  options?: readonly string[];
  hint?: string;
  /** Only meaningful for SDK-style projects. */
  sdkOnly?: boolean;
  /** Extra search words. */
  keywords?: string;
}
export interface PageDef { id: string; title: string; fields: readonly FieldDef[] }

const bool = (prop: string, label: string, hint?: string): FieldDef => ({ prop, label, kind: 'bool', hint });
const text = (prop: string, label: string, hint?: string): FieldDef => ({ prop, label, kind: 'text', hint });

export const FORM_PAGES: readonly PageDef[] = [
  {
    id: 'application', title: 'Application', fields: [
      { prop: 'OutputType', label: 'Output type', kind: 'enum', options: ['Exe', 'WinExe', 'Library'], hint: 'Exe = console, WinExe = GUI (WPF/WinForms), Library = DLL.' },
      { prop: '@tfms', label: 'Target framework(s)', kind: 'tfms', keywords: 'TargetFramework TargetFrameworks net8.0 multi-target' },
      text('RootNamespace', 'Default namespace'),
      text('AssemblyName', 'Assembly name'),
      text('StartupObject', 'Startup object', 'Fully qualified type that contains Main.'),
      { prop: 'ApplicationIcon', label: 'Application icon', kind: 'path', hint: '.ico file embedded into the executable.' },
      { prop: 'ApplicationManifest', label: 'Application manifest', kind: 'path' },
      text('Version', 'Version', 'e.g. 1.0.0'),
      text('AssemblyVersion', 'Assembly version'),
      text('FileVersion', 'File version'),
      text('Company', 'Company'),
      text('Product', 'Product'),
      text('Copyright', 'Copyright'),
      text('NeutralLanguage', 'Neutral language', 'e.g. en-US, fa-IR'),
    ],
  },
  {
    id: 'build', title: 'Build', fields: [
      { prop: 'Nullable', label: 'Nullable reference types', kind: 'enum', options: ['enable', 'disable', 'warnings', 'annotations'] },
      { prop: 'ImplicitUsings', label: 'Implicit global usings', kind: 'enum', options: ['enable', 'disable'] },
      { prop: 'LangVersion', label: 'Language version', kind: 'enum', options: ['latest', 'preview', 'default', 'latestMajor', '15.0', '14.0', '13.0', '12.0', '11.0', '10.0', '9.0', '8.0', '7.3'] },
      bool('TreatWarningsAsErrors', 'Treat warnings as errors'),
      { prop: 'WarningsAsErrors', label: 'Warnings as errors', kind: 'chips', hint: 'Warning codes, e.g. CS8600 or nullable.' },
      { prop: 'NoWarn', label: 'Suppress warnings', kind: 'chips', hint: 'Warning codes, e.g. CS1591.' },
      bool('Optimize', 'Optimize code'),
      { prop: 'DebugType', label: 'Debug symbols', kind: 'enum', options: ['none', 'portable', 'embedded', 'full', 'pdbonly'] },
      { prop: 'DefineConstants', label: 'Conditional symbols', kind: 'chips' },
      bool('AllowUnsafeBlocks', 'Allow unsafe code'),
      bool('GenerateDocumentationFile', 'XML documentation file'),
      bool('Deterministic', 'Deterministic build'),
      bool('ProduceReferenceAssembly', 'Produce reference assembly'),
      { prop: 'PlatformTarget', label: 'Platform target', kind: 'enum', options: ['AnyCPU', 'x86', 'x64', 'ARM64'] },
      bool('Prefer32Bit', 'Prefer 32-bit', 'Only for AnyCPU executables on .NET Framework.'),
    ],
  },
  {
    id: 'windows', title: 'WPF / Windows', fields: [
      bool('UseWPF', 'Use WPF', 'Requires a -windows target framework.'),
      bool('UseWindowsForms', 'Use Windows Forms', 'Requires a -windows target framework.'),
      bool('EnableWindowsTargeting', 'Enable Windows targeting', 'Build -windows projects on non-Windows machines.'),
      text('SupportedOSPlatformVersion', 'Supported OS version', 'e.g. 7.0 or 10.0.19041.0'),
      { prop: 'ApplicationHighDpiMode', label: 'High DPI mode (WinForms)', kind: 'enum', options: ['SystemAware', 'PerMonitorV2', 'PerMonitor', 'DpiUnaware', 'DpiUnawareGdiScaled'] },
      bool('ForceDesignerDpiUnaware', 'Designer is DPI-unaware (WinForms)'),
      bool('ImportWindowsDesktopTargets', 'Import Windows Desktop targets', 'Legacy (.NET Framework) projects only.'),
    ],
  },
  {
    id: 'package', title: 'Package', fields: [
      bool('IsPackable', 'Packable'),
      text('PackageId', 'Package id'),
      text('Authors', 'Authors'),
      text('Description', 'Description'),
      text('PackageLicenseExpression', 'License expression', 'SPDX id, e.g. MIT'),
      text('RepositoryUrl', 'Repository URL'),
      { prop: 'PackageTags', label: 'Tags', kind: 'chips' },
      text('PackageReadmeFile', 'Readme file'),
      bool('GeneratePackageOnBuild', 'Generate package on build'),
    ],
  },
];

export const OTHER_PAGES: readonly { id: string; title: string }[] = [
  { id: 'dependencies', title: 'Dependencies' },
  { id: 'items', title: 'Items & Resources' },
  { id: 'launch', title: 'Launch Profiles' },
  { id: 'advanced', title: 'Advanced' },
  { id: 'solution', title: 'Solution' },
];

export const splitList = (v: string | undefined): string[] => (v ? v.split(';').map((x) => x.trim()).filter(Boolean) : []);
export const joinList = (l: readonly string[]): string => l.join(';');

/** Project-level validation hints shown above the forms. */
export function validationHints(get: (prop: string) => string | undefined, isSdk: boolean): string[] {
  const out: string[] = [];
  const tfm = (get('TargetFramework') ?? get('TargetFrameworks') ?? '').toLowerCase();
  const on = (p: string): boolean => get(p)?.toLowerCase() === 'true';
  if (isSdk && !tfm) out.push('No TargetFramework is set (and none is inherited).');
  if ((on('UseWPF') || on('UseWindowsForms')) && tfm && !tfm.includes('-windows')) out.push('UseWPF / UseWindowsForms require a -windows target framework such as net8.0-windows.');
  if (isSdk && !get('Nullable')) out.push('Nullable reference types are not enabled.');
  if (isSdk && !get('OutputType') && (on('UseWPF') || on('UseWindowsForms'))) out.push('OutputType is not set: WPF/WinForms apps normally use WinExe.');
  return out;
}
