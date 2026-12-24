// State of the Shader Tools window.
import { create } from 'zustand';
import type { InstallProgress } from '../../toolchain/provision';
import type { ReflectionRow } from '../../toolchain/reflection';
import type { ToolStatus } from '../../toolchain/types';
import type { MatrixRow } from '../../toolchain/validate';

export type ToolsTab = 'output' | 'validation' | 'reflection' | 'provisioning';

export interface OutputLine {
  id: number;
  kind: 'command' | 'out' | 'error' | 'info';
  text: string;
  /** Target of a click. */
  path?: string;
  line?: number;
}

export interface BatchRow {
  path: string;
  ok: boolean;
  summary: string;
  line: number;
}

interface ToolsState {
  tab: ToolsTab;
  detecting: boolean;
  statuses: ToolStatus[];
  installed: string[];
  progress: InstallProgress | null;
  installError: string | null;
  lines: OutputLine[];
  matrix: { path: string; rows: MatrixRow[] } | null;
  batch: { title: string; done: number; total: number; running: boolean; rows: BatchRow[] } | null;
  reflection: { path: string; source: string; rows: ReflectionRow[] } | null;
}

export const useTools = create<ToolsState>(() => ({
  tab: 'output',
  detecting: false,
  statuses: [],
  installed: [],
  progress: null,
  installError: null,
  lines: [],
  matrix: null,
  batch: null,
  reflection: null,
}));

const MAX_LINES = 2000;
let nextLine = 0;

export function appendOutput(entries: Omit<OutputLine, 'id'>[]): void {
  if (!entries.length) return;
  useTools.setState((s) => ({ lines: [...s.lines, ...entries.map((e) => ({ ...e, id: nextLine++ }))].slice(-MAX_LINES) }));
}
