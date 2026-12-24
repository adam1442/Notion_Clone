import { activateFeature } from '../scoped';

/** Built-in plugin `kekenik.editorconfig`: the feature itself lives in `features/editorconfig` and stays lazy. */
export const activate = activateFeature(() => import('@/features/editorconfig/register'));
