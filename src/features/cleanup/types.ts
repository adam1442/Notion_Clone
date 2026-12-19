export type CleanupStepId = 'trimWhitespace' | 'finalNewline' | 'lspFormat' | 'organizeUsings' | 'dotnetWhitespace' | 'dotnetStyle' | 'dotnetAnalyzers' | 'xamlFormat' | 'editorconfigOnly';
export type CleanupScope = 'file' | 'folder' | 'project' | 'solution';
export type Severity = 'info' | 'warn' | 'error';

export interface CleanupProfile {
  id: string;
  name: string;
  steps: CleanupStepId[];
  /** `--severity` for the dotnet format style / analyzers steps. */
  severity: Severity;
  /** Space / comma separated diagnostic ids for `--diagnostics` (e.g. `IDE0005 IDE0011`); empty = whatever .editorconfig says. */
  diagnostics: string;
}

/** Anchor path (file, folder, project or solution file) + the scope the dialog starts with. */
export interface CleanupRequest { scope: CleanupScope; path: string }

export interface Finding { file: string; line: number; col: number; rule: string; text: string; step: CleanupStepId }

export interface PreviewResult {
  findings: Finding[];
  files: number;
  byRule: Record<string, number>;
  notes: string[];
  /** False when the SDK / dotnet format is missing (dotnet steps will be skipped). */
  dotnetOk: boolean;
}

export interface CleanupOutcome {
  /** path → revision id of the “Before cleanup” snapshot. */
  snapshots: Record<string, string>;
  changed: string[];
  notes: string[];
  cancelled: boolean;
}
