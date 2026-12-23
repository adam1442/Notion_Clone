import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.dependencies`: the feature itself lives in `features/dependencies` and stays lazy. */
export const activate = activateFeature(() => import('@/features/dependencies/register'));
