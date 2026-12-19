/** Lazy wiring of the MSBuild language host and the JSON schema helpers (nothing loads until a matching document opens). */
import { docEvents, listDocs, type Doc } from '@/features/editor/service/documents';
import type { MsbuildHost } from './lang/host';

let hostPromise: Promise<MsbuildHost> | null = null;
let jsonStarted = false;
const ensure = (): Promise<MsbuildHost> => (hostPromise ??= import('./lang/host').then((m) => m.startMsbuild()));

const watched = new WeakSet<object>();
const JSON_FILES = new Set(['launchsettings.json', 'global.json']);

function consider(doc: Doc): void {
  if (!watched.has(doc.model)) {
    watched.add(doc.model);
    doc.model.onDidChangeLanguage((e) => {
      if (e.newLanguage === 'msbuild') void ensure().then((h) => h.attach(doc));
      else if (hostPromise) void hostPromise.then((h) => h.detach(doc.key));
    });
  }
  if (doc.model.getLanguageId() === 'msbuild') void ensure().then((h) => h.attach(doc));
  const name = doc.path.replaceAll('\\', '/').split('/').pop()?.toLowerCase() ?? '';
  if (!jsonStarted && JSON_FILES.has(name)) {
    jsonStarted = true;
    void import('../launch/jsonHost').then((m) => m.startJsonSchemas());
  }
}

export function wireMsbuildLanguage(): void {
  docEvents.opened.event(consider);
  docEvents.disposed.event((key) => { if (hostPromise) void hostPromise.then((h) => h.detach(key)); });
  listDocs().forEach(consider);
}
