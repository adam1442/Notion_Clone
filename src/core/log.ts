export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const order: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };
let minLevel: LogLevel = 'info';

export function setLogLevel(level: LogLevel): void {
  minLevel = level;
}

export interface Logger {
  debug(msg: string, ...rest: unknown[]): void;
  info(msg: string, ...rest: unknown[]): void;
  warn(msg: string, ...rest: unknown[]): void;
  error(msg: string, ...rest: unknown[]): void;
}

/* ------------------------------------------------------------------ application log ring buffer (agent 5) */

export interface AppLogLine {
  t: number;
  level: LogLevel;
  scope: string;
  text: string;
}

/** Hard bound: the application log never holds more than this many lines (weak-hardware friendly). */
export const APP_LOG_MAX = 2000;
let ring: AppLogLine[] = [];
let logVersion = 0;
const logListeners = new Set<() => void>();
let notifyTimer: ReturnType<typeof setTimeout> | null = null;

function describe(v: unknown): string {
  if (v instanceof Error) return v.message;
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
}

function record(level: LogLevel, scope: string, msg: string, rest: unknown[]): void {
  const text = rest.length ? `${msg} ${rest.map(describe).join(' ')}` : msg;
  ring.push({ t: Date.now(), level, scope, text });
  if (ring.length > APP_LOG_MAX + 200) ring = ring.slice(ring.length - APP_LOG_MAX);
  logVersion++;
  notifyTimer ??= setTimeout(() => {
    notifyTimer = null;
    for (const l of Array.from(logListeners)) l();
  }, 150);
}

/** Read access for the Output / Services windows. */
export const appLog = {
  lines(): readonly AppLogLine[] {
    return ring.length > APP_LOG_MAX ? ring.slice(ring.length - APP_LOG_MAX) : ring;
  },
  clear(): void {
    ring = [];
    logVersion++;
    for (const l of Array.from(logListeners)) l();
  },
  version: (): number => logVersion,
  subscribe(cb: () => void): () => void {
    logListeners.add(cb);
    return () => {
      logListeners.delete(cb);
    };
  },
};

export function createLogger(scope: string): Logger {
  const emit = (level: LogLevel, msg: string, rest: unknown[]): void => {
    if (order[level] < order[minLevel]) return;
    record(level, scope, msg, rest);
    const line = `[${scope}] ${msg}`;
    if (level === 'error') console.error(line, ...rest);
    else if (level === 'warn') console.warn(line, ...rest);
    else console.log(line, ...rest);
  };
  return {
    debug: (m, ...r) => emit('debug', m, r),
    info: (m, ...r) => emit('info', m, r),
    warn: (m, ...r) => emit('warn', m, r),
    error: (m, ...r) => emit('error', m, r),
  };
}
