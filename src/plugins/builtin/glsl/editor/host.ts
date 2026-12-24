// Everything the editor integration needs from the application. app/appHost.ts implements it; tests use a fake.
import type * as Monaco from 'monaco-editor';
import type { Transport } from './client';
import type { IncludeHost } from './includes';
import type { FileEditDto, MarkerDto, ServerSettings, TargetChoice } from './protocol';

export interface FormatPreferences {
  braceStyle: 'allman' | 'kr';
  maxBlankLines: number;
  alignConsecutiveAssignments: boolean;
  indentDirectives: boolean;
}

export interface GlslHost extends IncludeHost {
  monaco: typeof Monaco;
  createTransport(): Transport;
  pathOf(model: Monaco.editor.ITextModel): string;
  uriOf(path: string): Monaco.Uri;
  publishMarkers(model: Monaco.editor.ITextModel, markers: Monaco.editor.IMarkerData[]): void;
  /** Problems tool window; an empty list removes the file. */
  setProblems(path: string, markers: readonly MarkerDto[]): void;
  settings(): ServerSettings;
  flag(key: string): boolean;
  formatPreferences(): FormatPreferences;
  /** `insert_final_newline` of .editorconfig (default true). */
  finalNewline(path: string): boolean;
  defaultTarget(): TargetChoice;
  listDir(path: string): Promise<{ path: string; directory: boolean }[]>;
  /** Null when the file does not exist. */
  readWorkspaceFile(name: string): Promise<string | null>;
  writeWorkspaceFile(name: string, text: string): Promise<void>;
  applyFileEdits(label: string, edits: FileEditDto[]): Promise<void>;
  openFile(path: string, line?: number, column?: number): void;
  showText(title: string, markdown: string): void;
  status(uri: string, value: { target: string; errors: number; warnings: number } | null): void;
  warn(message: string): void;
  notice(message: string): void;
}
