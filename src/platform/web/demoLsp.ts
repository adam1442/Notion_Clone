import { DemoTransport } from '@/features/lsp/demo/DemoTransport';
import type { LanguageServerHost, LspTransport } from '../types';

/** Browser language-server host: always the heuristic demo server (a Web Worker created lazily on `start`). */
export class DemoLspHost implements LanguageServerHost {
  createTransport(_kind: 'native' | 'demo'): LspTransport {
    return new DemoTransport();
  }
}
