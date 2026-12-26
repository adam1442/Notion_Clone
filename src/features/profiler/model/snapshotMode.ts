import { getSetting } from '@/features/settings/api';
import { isLowMemory, knownRam, type LowMemorySetting } from './lowMemory';

/** Low-memory mode takes snapshots that only count objects by type. */
export function snapshotModeParams(): { mode?: 'types' } {
  return isLowMemory(getSetting<LowMemorySetting>('profiler.lowMemoryMode') || 'auto', knownRam()) ? { mode: 'types' } : {};
}
