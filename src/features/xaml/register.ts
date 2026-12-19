import { registerAction } from '@/actions/registry';
import { docEvents, listDocs, type Doc } from '@/features/editor/service/documents';
import { registerSettings } from '@/features/settings/registry';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { XamlStatusNote } from './StatusNote';
import { XAML_DEFINITIONS } from './settings';
import type { XamlHost } from './host';
import { registerProjectFeatures } from './project/register';
import { registerX3 } from './x3/register';
import { registerCodeBehind } from './codebehind/register';
import './preview/register';

/**
 * XAML language support (agent X1). Nothing heavy is loaded here: the first model whose language is `xaml` triggers the
 * dynamic import of `./host` (service + catalog + Monaco providers). Without XAML files this file costs a few settings.
 */
registerSettings(XAML_DEFINITIONS);
statusBarWidgets.register({ id: 'xaml', title: 'XAML', align: 'right', priority: 44, component: XamlStatusNote });

let hostPromise: Promise<XamlHost> | null = null;
const ensure = (): Promise<XamlHost> => (hostPromise ??= import('./host').then((m) => m.startXaml()));

registerProjectFeatures(ensure);
registerX3(ensure);
registerCodeBehind(ensure, () => hostPromise !== null);

const watched = new WeakSet<object>();
function consider(doc: Doc): void {
  if (!watched.has(doc.model)) {
    watched.add(doc.model);
    doc.model.onDidChangeLanguage((e) => {
      if (e.newLanguage === 'xaml') void ensure().then((h) => h.attach(doc));
      else if (hostPromise) void hostPromise.then((h) => h.detach(doc.key));
    });
  }
  if (doc.model.getLanguageId() === 'xaml') void ensure().then((h) => h.attach(doc));
}

docEvents.opened.event(consider);
listDocs().forEach(consider);

registerAction({
  id: 'xaml.reloadCatalogs',
  title: 'XAML: Reload Extra Catalogs',
  category: 'Editor',
  run: () => void (hostPromise ? hostPromise.then((h) => h.reloadCatalogs()) : undefined),
});
