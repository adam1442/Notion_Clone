import { getSetting } from '@/features/settings/api';
import { isLowMemory, knownRam, type LowMemorySetting } from './lowMemory';
import { DEFAULT_OPTIONS } from './presets';

/** Low-memory mode takes snapshots that only count objects by type. */
export function snapshotModeParams(): { mode?: 'types' } {
  return isLowMemory(getSetting<LowMemorySetting>('profiler.lowMemoryMode') || 'auto', knownRam()) ? { mode: 'types' } : {};
}

/** What every `snapshot.take` takes from the settings. Without the user's quota the host deletes no old sessions. */
export function snapshotParams(): { mode?: 'types'; quotaMB: number } {
  return { ...snapshotModeParams(), quotaMB: getSetting<number>('profiler.sessionQuotaMB') || DEFAULT_OPTIONS.quotaMB };
}
