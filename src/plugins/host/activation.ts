import { extname, basename } from '@/platform/path';
import type { PluginManifest } from '../packaging/manifestTypes';
import { ERROR_BUDGET } from './types';

/** Events the host can raise. `onCommand`/`onSetting` carry the id/key. */
export type ActivationTrigger =
  | { type: 'startup' }
  | { type: 'language'; languageId: string }
  | { type: 'fileExtension'; extension: string }
  | { type: 'command'; id: string }
  | { type: 'workspaceContains'; glob: string }
  | { type: 'setting'; key: string };

export function triggerToEvent(t: ActivationTrigger): string {
  switch (t.type) {
    case 'startup': return 'onStartup';
    case 'language': return `onLanguage:${t.languageId}`;
    case 'fileExtension': return `onFileExtension:${t.extension.toLowerCase()}`;
    case 'command': return `onCommand:${t.id}`;
    case 'workspaceContains': return `onWorkspaceContains:${t.glob}`;
    case 'setting': return `onSetting:${t.key}`;
  }
}

/**
 * Does the manifest react to this trigger? `*` matches `onStartup` and every other event.
 * Contributed commands implicitly activate on invocation (as users expect from the palette).
 */
export function manifestListensTo(manifest: PluginManifest, t: ActivationTrigger): boolean {
  const events = manifest.activationEvents;
  if (events.includes('*')) return true;
  if (events.includes(triggerToEvent(t))) return true;
  if (t.type === 'command') return manifest.contributes.commands?.some((c) => c.id === t.id) ?? false;
  if (t.type === 'language') return manifest.contributes.languages?.some((l) => l.id === t.languageId && events.length === 0) ?? false;
  return false;
}

/** Does the plugin recommend itself for this file (used by the "suggest a plugin" notification)? */
export function recommendationMatches(manifest: PluginManifest, path: string): boolean {
  const name = basename(path).toLowerCase();
  const ext = extname(name).toLowerCase();
  const { fileExtensions, fileNames } = manifest.recommendations;
  return (ext !== '' && fileExtensions.some((e) => e.toLowerCase() === ext)) || fileNames.some((n) => n.toLowerCase() === name);
}

/** Failures still inside the budget window (pure, so it is trivially testable). */
export function pruneFailures(failures: readonly number[], now: number): number[] {
  return failures.filter((t) => now - t < ERROR_BUDGET.windowMs);
}

export function budgetExhausted(failures: readonly number[], now: number): boolean {
  return pruneFailures(failures, now).length >= ERROR_BUDGET.failures;
}
