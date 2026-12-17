import type * as M from 'monaco-editor';
import type { DocumentSync } from '../DocumentSync';
import type { LspClient } from '../LspClient';
import type { LspSettings } from '../settings';

/** Everything an adapter needs. Adapters return a disposable that unregisters their Monaco providers. */
export interface AdapterContext {
  monaco: typeof M;
  client: LspClient;
  sync: DocumentSync;
  /** Monaco language ids this server handles. */
  languages: readonly string[];
  settings(): LspSettings;
}
export type Adapter = (ctx: AdapterContext) => M.IDisposable;

export function combine(...ds: M.IDisposable[]): M.IDisposable {
  return { dispose: () => ds.forEach((d) => d.dispose()) };
}
