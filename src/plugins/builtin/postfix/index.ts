import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.postfix`: the feature itself lives in `features/postfix` and stays lazy. */
export const activate = activateFeature(() => import('@/features/postfix/register'));
