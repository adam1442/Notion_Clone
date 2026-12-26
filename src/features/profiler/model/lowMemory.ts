import type { RamInfo } from '../host/protocol';
import { DEFAULT_OPTIONS } from './presets';
import type { RecordingSettings } from '../host/protocol';

export type LowMemorySetting = 'auto' | 'on' | 'off';

const GB = 1024 ** 3;
/** A "4 GB" PC reports a bit less than 4 GiB; the margin also covers 4 GB VMs with a small reserve. */
export const LOW_TOTAL_BYTES = 4.25 * GB;
export const LOW_AVAILABLE_BYTES = 1.5 * GB;
const EXPLAINED_KEY = 'kk.profiler.lowMemoryExplained';

/** `auto` decides from the host's RAM estimate; unknown RAM (0 or missing) is not treated as low. */
export function isLowMemory(setting: LowMemorySetting, ram: RamInfo | null | undefined): boolean {
  if (setting !== 'auto') return setting === 'on';
  if (!ram || !(ram.totalBytes > 0)) return false;
  return ram.totalBytes <= LOW_TOTAL_BYTES || (ram.availableBytes > 0 && ram.availableBytes < LOW_AVAILABLE_BYTES);
}

/** Smaller buffer and stricter caps. The default 30 s becomes 20 s; a length the user chose is kept. */
export function lowMemorySettings(s: RecordingSettings): RecordingSettings {
  return {
    ...s,
    bufferMB: Math.min(s.bufferMB, 32),
    durationSeconds: s.durationSeconds === DEFAULT_OPTIONS.durationSeconds ? 20 : Math.min(s.durationSeconds, 120),
    maxDurationSeconds: Math.min(s.maxDurationSeconds, 120),
    maxFileMB: Math.min(s.maxFileMB, 512),
  };
}

let lastRam: RamInfo | null = null;
export const noteRam = (ram: RamInfo | null | undefined): void => { if (ram) lastRam = ram; };
export const knownRam = (): RamInfo | null => lastRam;

/** True the first time only (remembered across restarts when storage is available). */
export function shouldExplain(storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage): boolean {
  try {
    if (!storage || storage.getItem(EXPLAINED_KEY)) return false;
    storage.setItem(EXPLAINED_KEY, '1');
    return true;
  } catch { return false; }
}
