import type { CaptureProfileId, RecordingGoal, RecordingSettings } from '../host/protocol';

export type PresetId = 'find' | 'cpu' | 'memory' | 'startup' | 'everything';
export interface Preset {
  id: PresetId;
  profile: CaptureProfileId;
  goals: RecordingGoal[];
  /** The app must be started suspended by the host to see its first method (the Run window is then not used). */
  launchSuspended: boolean;
  /** Shown in Simple mode. */
  simple: boolean;
}

/**
 * "Find problems" uses the `full` capture profile on purpose: a beginner should get CPU, GC, exceptions, allocations and
 * freezes from one recording. It costs more than `cpu` (see CAPTURE.md ▸ Profiles); Advanced users can pick the lighter ones.
 */
export const PRESETS: readonly Preset[] = [
  { id: 'find', profile: 'full', goals: ['cpu', 'memory', 'freeze', 'exceptions'], launchSuspended: false, simple: true },
  { id: 'cpu', profile: 'cpu', goals: ['cpu'], launchSuspended: false, simple: false },
  { id: 'memory', profile: 'memory', goals: ['memory'], launchSuspended: false, simple: false },
  { id: 'startup', profile: 'startup', goals: ['startup'], launchSuspended: true, simple: false },
  { id: 'everything', profile: 'full', goals: ['cpu', 'memory', 'freeze', 'exceptions', 'startup'], launchSuspended: false, simple: false },
];

export const presetById = (id: PresetId): Preset => PRESETS.find((p) => p.id === id) ?? PRESETS[0]!;

export interface RecordingOptions {
  durationSeconds: number;
  maxDurationSeconds: number;
  bufferMB: number;
  quotaMB: number;
  includeFreezes: boolean;
}

export const DEFAULT_OPTIONS: RecordingOptions = { durationSeconds: 30, maxDurationSeconds: 300, bufferMB: 64, quotaMB: 2048, includeFreezes: true };

/** Limits of the Advanced inputs (the host clamps again; this keeps the UI honest). */
export const LIMITS = { durationSeconds: { min: 5, max: 300 }, bufferMB: { min: 16, max: 256 } } as const;

export const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, Number.isFinite(n) ? n : min));

/** Turns a preset and the user's options into the host's `RecordingSettings`. */
export function buildSettings(preset: Preset, o: RecordingOptions): RecordingSettings {
  const goals = [...preset.goals];
  let profile = preset.profile;
  if (o.includeFreezes) {
    if (!goals.includes('freeze')) goals.push('freeze');
    // The `memory` profile has no sample profiler, so freezes could not be found.
    if (profile === 'memory') profile = 'full';
  }
  const maxDurationSeconds = Math.max(o.maxDurationSeconds, o.durationSeconds);
  return {
    durationSeconds: clamp(Math.round(o.durationSeconds), LIMITS.durationSeconds.min, Math.min(LIMITS.durationSeconds.max, maxDurationSeconds)),
    maxDurationSeconds,
    bufferMB: clamp(Math.round(o.bufferMB), LIMITS.bufferMB.min, LIMITS.bufferMB.max),
    maxFileMB: 1024,
    quotaMB: o.quotaMB,
    goals,
    profile,
    counterIntervalSeconds: 1,
    networkEvents: false,
    gcSurvival: false,
  };
}
