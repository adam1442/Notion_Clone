// Messages between the editor (main thread) and the GLSL analysis worker.
// All positions are Monaco-shaped (1-based line and column, UTF-16 units) so the main thread needs no file texts.
import type { SeveritySetting } from '../engine/checker/catalog';
import type { ShaderApi, ShaderProfile, ShaderStage, SpirvVersion } from '../engine/targets';

export const PROTOCOL_VERSION = 1;

export interface IRange {
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
}

export interface IPosition {
  lineNumber: number;
  column: number;
}

export interface TargetChoice {
  api?: ShaderApi;
  version?: number;
  profile?: ShaderProfile;
  stage?: ShaderStage;
  spirvVersion?: SpirvVersion;
}

export interface ServerSettings {
  diagnostics: boolean;
  delayMs: number;
  severity: Record<string, SeveritySetting>;
  includePaths: string[];
  maxFileSizeKB: number;
  snippets: boolean;
  autoParen: boolean;
  showDeprecated: boolean;
  powerSave: boolean;
}

export interface ContentChange {
  offset: number;
  length: number;
  text: string;
}

export interface MarkerDto extends IRange {
  code: string;
  message: string;
  /** Monaco `MarkerSeverity`: 8 error, 4 warning, 2 info, 1 hint. */
  severity: number;
  /** Monaco `MarkerTag`: 1 unnecessary, 2 deprecated. */
  tags: number[];
  related: (IRange & { path: string; message: string })[];
}

export interface EditDto {
  range: IRange;
  text: string;
}

export interface FileEditDto extends EditDto {
  path: string;
}

export interface LocationDto {
  path: string;
  range: IRange;
}

/** An `#include` the worker could not satisfy from its cache; `key` identifies it in the answer. */
export interface WantedInclude {
  key: string;
  requester: string;
  path: string;
  kind: 'quote' | 'angle';
}

export interface IncludeAnswer {
  key: string;
  /** Resolved absolute path, or null when the file does not exist or may not be read. */
  path: string | null;
  text: string | null;
}

export type ToServer =
  | { v: 1; type: 'config'; settings: ServerSettings }
  | { v: 1; type: 'open'; uri: string; path: string; version: number; text: string; target: TargetChoice }
  | { v: 1; type: 'change'; uri: string; version: number; changes: ContentChange[] }
  | { v: 1; type: 'retarget'; uri: string; target: TargetChoice }
  | { v: 1; type: 'close'; uri: string }
  | { v: 1; type: 'active'; uri: string }
  | { v: 1; type: 'includes'; answers: IncludeAnswer[] }
  | { v: 1; type: 'filesChanged'; paths: string[] }
  | { v: 1; type: 'request'; id: number; method: string; uri: string; version: number; params: unknown }
  | { v: 1; type: 'cancel'; id: number };

export type FromServer =
  | { v: 1; type: 'response'; id: number; result: unknown; stale?: boolean; error?: string }
  | { v: 1; type: 'diagnostics'; uri: string; version: number; markers: MarkerDto[]; inactive: IRange[]; target: string }
  | { v: 1; type: 'needIncludes'; wanted: WantedInclude[] };
