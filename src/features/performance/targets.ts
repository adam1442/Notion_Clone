/** Target discovery moved to the shared module `features/profiler/targets` (used by both monitors). */
export { useManualPid, useRunTargets as usePerfTargets } from '../profiler/targets';
export type { RunTarget as PerfTarget } from '../profiler/targets';
