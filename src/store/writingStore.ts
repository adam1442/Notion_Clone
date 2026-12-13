import { create } from 'zustand';

/**
 * Writing-experience preferences (phase 6B, B5). Device-level UI choices kept in localStorage (like the
 * feature flags and glass prefs): they must apply synchronously when an editor mounts and are not workspace
 * data, so they are not part of exports.
 */
const STORAGE_KEY = 'daftar.writing';
export const DEFAULT_GOAL = 500;

export interface WritingPrefs {
  typewriter: boolean;
  dim: boolean;
  goalOn: boolean;
  goal: number;
}

const DEFAULTS: WritingPrefs = { typewriter: false, dim: false, goalOn: false, goal: DEFAULT_GOAL };

export function parseWriting(raw: unknown): WritingPrefs {
  if (typeof raw !== 'object' || raw === null) return DEFAULTS;
  const r = raw as Record<string, unknown>;
  const goal = typeof r['goal'] === 'number' && r['goal'] >= 1 && r['goal'] <= 100_000 ? Math.round(r['goal']) : DEFAULT_GOAL;
  return {
    typewriter: r['typewriter'] === true,
    dim: r['dim'] === true,
    goalOn: r['goalOn'] === true,
    goal,
  };
}

function read(): WritingPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? parseWriting(JSON.parse(raw)) : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

interface WritingState extends WritingPrefs {
  patch: (change: Partial<WritingPrefs>) => void;
}

export const useWritingStore = create<WritingState>()((set, get) => ({
  ...read(),
  patch: (change) => {
    set(change);
    const { typewriter, dim, goalOn, goal } = get();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ typewriter, dim, goalOn, goal }));
    } catch {
      /* storage unavailable: applies for this session only */
    }
  },
}));
