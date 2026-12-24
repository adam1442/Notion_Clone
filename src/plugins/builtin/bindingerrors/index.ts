import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.bindingerrors`: the feature itself lives in `features/bindingErrors` and stays lazy. */
export const activate = activateFeature(() => import('@/features/bindingErrors/register'));
