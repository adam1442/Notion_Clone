import { useSetting } from '@/features/settings/api';
import { useProfilerUi, type Mode } from '../store/uiStore';

/** Simple / Advanced: the per-workspace choice wins over the global setting `profiler.mode`. */
export function useMode(): Mode {
  const setting = useSetting<string>('profiler.mode');
  const local = useProfilerUi((s) => s.mode);
  return local ?? (setting === 'advanced' ? 'advanced' : 'simple');
}
