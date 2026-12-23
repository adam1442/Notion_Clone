import { Emitter } from '@/core/events';
import type { OutputChannel } from '../api/types';

export interface LogLine {
  t: number;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export const LOG_CAPACITY = 500;

/** Per-plugin output channel: a bounded ring buffer plus a change event (the Plugin Manager shows it). */
export class PluginLog implements OutputChannel {
  private lines: LogLine[] = [];
  private readonly emitter = new Emitter<LogLine>();
  readonly onDidAppend = this.emitter.event;

  constructor(readonly pluginId: string) {}

  private push(level: LogLine['level'], message: string): void {
    const line: LogLine = { t: Date.now(), level, message: String(message).slice(0, 4000) };
    this.lines.push(line);
    if (this.lines.length > LOG_CAPACITY) this.lines.splice(0, this.lines.length - LOG_CAPACITY);
    this.emitter.fire(line);
  }

  info = (message: string): void => this.push('info', message);
  warn = (message: string): void => this.push('warn', message);
  error = (message: string): void => this.push('error', message);

  snapshot(): readonly LogLine[] {
    return this.lines;
  }

  clear(): void {
    this.lines = [];
  }
}
