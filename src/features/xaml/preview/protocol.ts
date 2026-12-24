/** Wire types of the XamlPreviewHost protocol (docs/XAML_PREVIEW_PROTOCOL.md). v2 (W3) is additive: sessions, cancel, listFonts, selfDiagnostics. */
export const PROTOCOL_VERSION = 2;
/** Oldest host protocol this editor still works with (a v1 host simply has no sessions/fonts/diagnostics). */
export const MIN_PROTOCOL_VERSION = 1;

export type PreviewBackground = 'transparent' | 'white' | 'dark' | 'checker';

export interface RenderOptions {
  promoteDesignAttributes?: boolean;
  tolerateUnknownTypes?: boolean;
  assignUids?: boolean;
  pngInlineLimitKb?: number;
  tempDir?: string;
  timeoutMs?: number;
  maxElements?: number;
  designDataContext?: boolean;
  flush?: boolean;
  /** v2: `auto` (default) expands Grid ColumnDefinitions="…" shorthand only on WPF < 10; `always` forces it (self-tests). */
  gridShorthand?: 'auto' | 'always' | 'never';
  /** v2: behave like an older WPF major for polyfill/theme decisions (never newer than the real one). */
  emulateWpfMajor?: number;
}

/** A project type the host may expand from source when it cannot be loaded. */
export interface SourceTypeInfo {
  /** CLR full name. */
  type: string;
  assembly?: string;
  kind: 'userControl' | 'control';
  /** control: simple name of the first framework base class. */
  base?: string;
  /** userControl: the .xaml; control: the declaring .cs. */
  file: string;
  /** control: the project's Themes/Generic.xaml. */
  theme?: string;
  /** Project directory of the declaring project. */
  root?: string;
}
export interface PlaceholderInfo { name: string; reason: 'unresolved' | 'undeclaredPrefix' | 'cycle' | 'depth' | 'size' | 'unreadable' | 'noStyle' }

export interface RenderRequest {
  xamlText?: string;
  xamlPath?: string;
  projectDir?: string;
  appXamlPath?: string;
  resourceDictionaries?: string[];
  loadAssemblies?: boolean;
  trusted?: boolean;
  /** Why the editor did not ask for assemblies; lets the host word its warnings truthfully. Absent when loading is requested. */
  assemblyState?: 'off' | 'untrusted' | 'notBuilt';
  assemblyPaths?: string[];
  assemblyDirs?: string[];
  sourceTypes?: SourceTypeInfo[];
  /** Unsaved editor buffers of source files. */
  sourceBuffers?: { path: string; text: string }[];
  /** Directories the host may read source files from. */
  projectDirs?: string[];
  width?: number;
  height?: number;
  dpi?: number;
  background?: PreviewBackground;
  options?: RenderOptions;
  /** v2: independent document slot of the host. Absent = the implicit v1 session. Stripped when the host speaks v1. */
  sessionId?: string;
  /** v2: `active` requests are served before queued `background` ones. */
  priority?: 'active' | 'background';
  /** v2 (W4): view switches of the design surface. `ltr`/`rtl` set FlowDirection on the host root; `language` is a BCP-47 tag (XmlLanguage); `theme` forces a Fluent theme (host capability `viewOverrides`). */
  flowDirection?: 'ltr' | 'rtl';
  language?: string;
  theme?: 'light' | 'dark';
}

export interface ElementInfo { uid: string; type: string; name?: string; x: number; y: number; w: number; h: number; parentUid?: string }
/** 1-based positions in the ORIGINAL text, end exclusive. */
export interface SourceSpan { uid: string; startLine: number; startCol: number; endLine: number; endCol: number; tagEndLine?: number; tagEndCol?: number }

export type HostErrorKind = 'xml' | 'parse' | 'type' | 'resource' | 'assembly' | 'unsupported' | 'timeout' | 'cancelled' | 'oom' | 'internal' | 'argument' | 'offline' | 'font' | 'io' | 'host';
/** `exceptionType` + `detail` (v2) carry the ORIGINAL exception chain verbatim — shown in the error card, never replaced by a generic text. */
export interface HostError { kind: HostErrorKind; message: string; line?: number; col?: number; exceptionType?: string; detail?: string }

export interface RenderResult {
  ok: boolean;
  cancelled?: boolean;
  /** True when the host could not be reached (not a XAML problem). */
  offline?: boolean;
  pngBase64?: string;
  pngPath?: string;
  pixelWidth?: number;
  pixelHeight?: number;
  dpi?: number;
  scale?: number;
  layoutWidth?: number;
  layoutHeight?: number;
  rootType?: string;
  elements?: ElementInfo[];
  elementsTruncated?: boolean;
  sourceMap?: SourceSpan[];
  warnings?: string[];
  /** Project files read (or tried) for source expansion. */
  sourceFiles?: string[];
  placeholders?: PlaceholderInfo[];
  elapsedMs?: number;
  restart?: boolean;
  hint?: string;
  error?: HostError;
}

export interface HelloInfo {
  version: string; runtime: string; wpfVersion: string; protocol: number; pid: number;
  /** v2 */
  capabilities?: string[]; minProtocol?: number; wpfMajor?: number; processArch?: string; workingSetMb?: number;
}
export interface HitTestResult { ok: boolean; uid?: string; chain?: string[] }

export const CANCELLED: RenderResult = { ok: false, cancelled: true, error: { kind: 'cancelled', message: 'Superseded by a newer render.' } };

export interface FontFaceInfo { weight: number; style: string; stretch: string }
export interface FontFamilyInfo {
  name: string;
  localizedNames?: string[];
  isSymbol?: boolean;
  isMonospace?: boolean;
  source: 'system' | 'user' | 'project';
  faces: FontFaceInfo[];
}
export interface ListFontsResult { ok: boolean; families: FontFamilyInfo[]; signature?: string; elapsedMs?: number; notes?: string[]; error?: HostError }

export interface DiagItem { section: string; key: string; value: string; status: 'ok' | 'warn' | 'fail' | 'info' }
export interface FontProbe { font: string; width: number; baselineWidth: number; applied: boolean; resolved?: string; note?: string }
export interface DiagnosticsResult { ok: boolean; diagnostics: DiagItem[]; probes: FontProbe[]; elapsedMs?: number; error?: HostError }
