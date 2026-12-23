import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.publish`: the feature itself lives in `features/publish` and stays lazy. */
export const activate = activateFeature(() => import('@/features/publish/register'));
