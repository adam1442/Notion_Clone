import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.resx`: the feature itself lives in `features/resx` and stays lazy. */
export const activate = activateFeature(() => import('@/features/resx/register'));
