import { completionContributors } from '../../service/contributors';
import { serviceHooks } from '../../service/hooks';
import { bindingContributors } from './completeBinding';
import { eventContributors } from './completeEvents';
import { typeContributors } from './completeTypes';
import { projectDiagnose } from './diagnostics';
import { envFor } from './envRegistry';
import { projectHover } from './hover';
import { enrichSymbols } from './outline';

/** Plugs every project-aware provider into the X1 language service (completion contributors + hover/diagnostic/outline hooks). */
export function installProjectProviders(): { dispose(): void } {
  const ds = [...typeContributors, ...bindingContributors, ...eventContributors].map((c) => completionContributors.register(c));
  ds.push(
    serviceHooks.register({
      id: 'wpf.project',
      catalog: (doc, catalog) => envFor(doc, catalog)?.cat,
      hover(i, offset) {
        const env = envFor(i.doc, i.catalog);
        return env ? projectHover(env, offset) : null;
      },
      diagnose(i, base) {
        const env = envFor(i.doc, i.catalog);
        return env ? projectDiagnose(env, base) : base;
      },
      symbols(i, base) {
        const env = envFor(i.doc, i.catalog);
        return env && env.p.ready ? enrichSymbols(env, base) : base;
      },
    }),
  );
  return { dispose: () => ds.forEach((d) => d.dispose()) };
}
