// Public types of the preprocessor (options and results).
import type { Diagnostic } from './diagnostics';
import type { MacroDef } from './macros';
import type { SourceMap, SourceText, TextRange } from './source';
import type { ExtensionBehavior, ShaderApi, ShaderProfile, ShaderStage, ShaderTarget, SpirvVersion } from './targets';
import type { Token } from './tokens';

export type IncludeKind = 'quote' | 'angle';

export interface ResolvedInclude {
  /** Stable key of the file (usually its absolute path); used for cycle detection, `#pragma once` and `__FILE__`. */
  id: string;
  text: string;
}

/** Synchronous include resolver: `requester` is the key of the including file. Return `null` if not found. */
export type IncludeResolver = (requester: string, path: string, kind: IncludeKind) => ResolvedInclude | null;

export interface TargetOptions {
  api?: ShaderApi;
  version?: number;
  profile?: ShaderProfile;
  stage?: ShaderStage;
  spirvVersion?: SpirvVersion;
  spirvOpenGL?: boolean;
  extensions?: ReadonlyMap<string, ExtensionBehavior> | Readonly<Record<string, ExtensionBehavior>>;
}

export interface PreprocessOptions {
  /** Target used until (and unless) a `#version` directive overrides version/profile. */
  target?: TargetOptions;
  /** Key of the main file (default `main`). */
  documentKey?: string;
  resolver?: IncludeResolver;
  /** Only used to make "include not found" messages helpful. */
  includePaths?: readonly string[];
  /** Extra `-D` style macros; `null` defines the macro with an empty body. */
  predefined?: Readonly<Record<string, string | number | null>>;
  /** Warn when an unknown identifier evaluates to 0 inside `#if`. */
  warnUndefinedInConditions?: boolean;
  /** Include nesting limit (default 32). */
  maxIncludeDepth?: number;
}

export interface VersionInfo {
  declared: boolean;
  version: number;
  profile: ShaderProfile;
  fileId: number;
  /** Range of the whole `#version` directive. */
  range: TextRange | null;
}

export interface DirectiveInfo {
  name: string;
  fileId: number;
  range: TextRange;
  /** False inside an inactive `#if` region. */
  active: boolean;
}

export interface ExtensionDirective {
  name: string;
  behavior: ExtensionBehavior;
  fileId: number;
  range: TextRange;
  nameRange: TextRange;
  known: boolean;
}

export interface InactiveRange {
  fileId: number;
  start: number;
  end: number;
}

export interface MacroUse {
  name: string;
  fileId: number;
  range: TextRange;
  definition: MacroDef;
}

export interface PragmaInfo {
  /** First word: `optimize`, `debug`, `STDGL`, `shader_stage`, `once`, ... */
  name: string;
  /** Text between the outermost parentheses (or the words after the name for `STDGL`). */
  args: string;
  raw: string;
  fileId: number;
  range: TextRange;
  stage?: ShaderStage;
}

export interface IncludeInfo {
  path: string;
  kind: IncludeKind;
  fileId: number;
  range: TextRange;
  resolvedKey: string | null;
  resolvedFileId: number | null;
}

export interface LineDirective {
  fileId: number;
  /** 0-based physical line of the directive. */
  directiveLine: number;
  /** Number the *next* line gets. */
  line: number;
  file: number | string | null;
}

export interface PreprocessResult {
  /** Expanded tokens, classified (keyword/identifier), terminated by an `eof` token of the main file. */
  tokens: Token[];
  source: SourceText;
  sourceMap: SourceMap;
  /** The effective target (after `#version` / `#extension`). */
  target: ShaderTarget;
  version: VersionInfo;
  extensions: Map<string, ExtensionBehavior>;
  extensionDirectives: ExtensionDirective[];
  inactiveRanges: InactiveRange[];
  directives: DirectiveInfo[];
  /** Macros alive at the end of the run (predefined ones included). */
  macros: Map<string, MacroDef>;
  /** Every `#define` in order of appearance (even if later `#undef`ed). */
  macroDefinitions: MacroDef[];
  macroUses: MacroUse[];
  pragmas: PragmaInfo[];
  includes: IncludeInfo[];
  lineDirectives: LineDirective[];
  diagnostics: Diagnostic[];
}
