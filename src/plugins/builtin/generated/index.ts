import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.generated`: the feature itself lives in `features/generated` and stays lazy. */
export const activate = activateFeature(() => import('@/features/generated/register'));
