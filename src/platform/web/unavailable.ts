import type { LanguageServerHost, ProcessService, PtyService } from '../types';

/**
 * The browser platform (`npm run dev`, unit tests) has files and settings but cannot start programs.
 * Everything that would need a process fails with this message instead of pretending to work.
 */
const DESKTOP_ONLY = 'This needs the Kekenik Code desktop app.';

const unavailable = (): Promise<never> => Promise.reject(new Error(DESKTOP_ONLY));

export const unavailableProcess: ProcessService = {
  spawn: unavailable,
  run: unavailable,
  which: async () => null,
};

export const unavailablePty: PtyService = {
  create: unavailable,
  detectShells: async () => [],
};

export const unavailableLsp: LanguageServerHost = {
  createTransport: () => ({
    start: unavailable,
    send: () => undefined,
    onMessage: () => () => undefined,
    onLog: () => () => undefined,
    onExit: () => () => undefined,
    stop: async () => undefined,
    pid: () => undefined,
  }),
};
