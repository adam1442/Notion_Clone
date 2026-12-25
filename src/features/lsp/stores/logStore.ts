import { detachString } from '@/core/strings';
import { create } from 'zustand';
import { Emitter } from '@/core/events';

export type LspLogLevel = 'error' | 'warn' | 'info' | 'log' | 'trace' | 'stderr';
export interface LspLogLine {
  t: number;
  level: LspLogLevel;
  text: string;
}

const MAX_LINES = 5000;
/** A single server line (serialized exception, JSON dump) may be huge; the buffer is bounded per line too. */
const MAX_LINE_CHARS = 8 * 1024;
let lines: LspLogLine[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

/** Bumped (throttled) whenever lines were appended — subscribe with a selector on `version`. */
export const useLspLog = create<{ version: number }>(() => ({ version: 0 }));

const appended = new Emitter<LspLogLine>();

/** Output ring buffer for the language server (5 000 lines). Shown by the Output/Log views of other agents. */
export const lspLogStore = {
  onAppend: appended.event,
  append(level: LspLogLevel, text: string): void {
    for (const part of text.split(/\r?\n/)) {
      if (part === '' && text.length > 0 && text.includes('\n')) continue;
      const bounded = part.length > MAX_LINE_CHARS ? `${part.slice(0, MAX_LINE_CHARS)}… (${part.length} characters)` : part;
      const line: LspLogLine = { t: Date.now(), level, text: detachString(bounded) };
      lines.push(line);
      appended.fire(line);
    }
    if (lines.length > MAX_LINES + 500) lines = lines.slice(lines.length - MAX_LINES);
    timer ??= setTimeout(() => {
      timer = null;
      useLspLog.setState((s) => ({ version: s.version + 1 }));
    }, 120);
  },
  lines(): readonly LspLogLine[] {
    return lines.length > MAX_LINES ? lines.slice(lines.length - MAX_LINES) : lines;
  },
  clear(): void {
    lines = [];
    useLspLog.setState((s) => ({ version: s.version + 1 }));
  },
  text(): string {
    return this.lines()
      .map((l) => `[${new Date(l.t).toISOString().slice(11, 23)}] ${l.level.padEnd(6)} ${l.text}`)
      .join('\n');
  },
};
