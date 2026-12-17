import { create } from 'zustand';
import type { HighlightLevel } from './types';

/**
 * Per-file “Highlighting level” (Rider's Hector, simplified). Session-only, keyed by the Monaco model URI string,
 * only explicit deviations from the default level are stored (memory-light).
 */
interface LevelState { levels: Record<string, HighlightLevel> }
export const useHighlightLevels = create<LevelState>(() => ({ levels: {} }));

export const getFileLevel = (uri: string, fallback: HighlightLevel): HighlightLevel => useHighlightLevels.getState().levels[uri] ?? fallback;

export function setFileLevel(uri: string, level: HighlightLevel | null): void {
  useHighlightLevels.setState((s) => {
    const levels = { ...s.levels };
    if (level === null) delete levels[uri];
    else levels[uri] = level;
    return { levels };
  });
}

export const NEXT_LEVEL: Record<HighlightLevel, HighlightLevel> = { all: 'errors', errors: 'syntax', syntax: 'all' };
