/** Wire types of the XamlPreviewHost protocol (docs/XAML_PREVIEW_PROTOCOL.md, protocol version 1). */
export const PROTOCOL_VERSION = 1;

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
}

export interface RenderRequest {
  xamlText?: string;
  xamlPath?: string;
  projectDir?: string;
  appXamlPath?: string;
  resourceDictionaries?: string[];
  loadAssemblies?: boolean;
  trusted?: boolean;
  assemblyPaths?: string[];
  assemblyDirs?: string[];
  width?: number;
  height?: number;
  dpi?: number;
  background?: PreviewBackground;
  options?: RenderOptions;
}

export interface ElementInfo { uid: string; type: string; name?: string; x: number; y: number; w: number; h: number; parentUid?: string }
/** 1-based positions in the ORIGINAL text, end exclusive. */
export interface SourceSpan { uid: string; startLine: number; startCol: number; endLine: number; endCol: number; tagEndLine?: number; tagEndCol?: number }

export type HostErrorKind = 'xml' | 'parse' | 'type' | 'resource' | 'assembly' | 'unsupported' | 'timeout' | 'cancelled' | 'oom' | 'internal' | 'argument' | 'offline';
export interface HostError { kind: HostErrorKind; message: string; line?: number; col?: number }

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
  elapsedMs?: number;
  restart?: boolean;
  hint?: string;
  error?: HostError;
}

export interface HelloInfo { version: string; runtime: string; wpfVersion: string; protocol: number; pid: number }
export interface HitTestResult { ok: boolean; uid?: string; chain?: string[] }

export const CANCELLED: RenderResult = { ok: false, cancelled: true, error: { kind: 'cancelled', message: 'Superseded by a newer render.' } };
