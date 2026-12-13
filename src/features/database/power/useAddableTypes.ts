import { PROP_TYPES, type PropType } from '@/core/model/database';
import { useFeaturesStore } from '@/store/featuresStore';

/**
 * Property types offered by "add property" menus. Relation/rollup and formula can be switched off in
 * Settings > Features; existing columns of those types keep working either way.
 */
export function useAddableTypes(): PropType[] {
  const relations = useFeaturesStore((s) => s.flags.relations);
  const formulas = useFeaturesStore((s) => s.flags.formulas);
  return PROP_TYPES.filter((type) => {
    if (type === 'title') return false;
    if (type === 'relation' || type === 'rollup') return relations;
    if (type === 'formula') return formulas;
    return true;
  });
}
