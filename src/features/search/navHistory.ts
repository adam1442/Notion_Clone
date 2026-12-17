import { create } from 'zustand';
import { EditorService } from '@/features/editor/service/EditorService';
import { normalizeKey } from '@/platform/path';
import { persistStore } from '@/state/persist';

/** Navigation history (Back/Forward/Last Edit Location), Recent Files and Recent Locations. Stacks are capped at 100 per window. */
export interface NavLoc { path: string; line: number; column: number; ts: number; text: string }
const CAP = 100;
const JUMP_LINES = 10;

interface NavState {
  back: NavLoc[];
  forward: NavLoc[];
  edits: NavLoc[];
  locations: NavLoc[];
  recentFiles: string[];
  recentEdited: string[];
}
export const useNav = create<NavState>(() => ({ back: [], forward: [], edits: [], locations: [], recentFiles: [], recentEdited: [] }));

const cap = <T,>(a: T[]): T[] => (a.length > CAP ? a.slice(a.length - CAP) : a);
let navigating = false;
let current: NavLoc | null = null;

function snapshot(path: string, line: number, column: number): NavLoc {
  const text = EditorService.getModel(EditorService.getDocument(path)?.model.uri ?? '')?.getLineContent(line) ?? '';
  return { path, line, column, ts: Date.now(), text: text.trim().slice(0, 160) };
}

function pushBack(loc: NavLoc): void {
  const s = useNav.getState();
  const last = s.back[s.back.length - 1];
  if (last && normalizeKey(last.path) === normalizeKey(loc.path) && Math.abs(last.line - loc.line) <= 2) return;
  useNav.setState({ back: cap([...s.back, loc]), forward: [], locations: cap([...s.locations.filter((l) => !(l.path === loc.path && l.line === loc.line)), loc]) });
}

async function goTo(loc: NavLoc): Promise<void> {
  navigating = true;
  try {
    await EditorService.openFile(loc.path, { line: loc.line, column: loc.column });
  } finally {
    setTimeout(() => (navigating = false), 600);
  }
}

export const nav = {
  canBack: (): boolean => useNav.getState().back.length > 0,
  canForward: (): boolean => useNav.getState().forward.length > 0,
  /** Record the current position as a jump origin (call before programmatic navigation: go to declaration, usages…). */
  recordJump(): void {
    if (current) pushBack({ ...current, ts: Date.now() });
  },
  async back(): Promise<void> {
    const s = useNav.getState();
    const target = s.back[s.back.length - 1];
    if (!target) return;
    useNav.setState({ back: s.back.slice(0, -1), forward: current ? cap([...s.forward, current]) : s.forward });
    await goTo(target);
  },
  async forward(): Promise<void> {
    const s = useNav.getState();
    const target = s.forward[s.forward.length - 1];
    if (!target) return;
    useNav.setState({ forward: s.forward.slice(0, -1), back: current ? cap([...s.back, current]) : s.back });
    await goTo(target);
  },
  async lastEdit(): Promise<void> {
    const e = useNav.getState().edits;
    const target = e[e.length - 1];
    if (target) await goTo(target);
  },
  go: goTo,
};

const mruPush = (list: string[], p: string, max = 50): string[] => [p, ...list.filter((x) => normalizeKey(x) !== normalizeKey(p))].slice(0, max);

/** Wires editor events into the history. Returns a disposer. */
export function installNavTracking(): () => void {
  const subs: Array<{ dispose(): void } | (() => void)> = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stable: NavLoc | null = null;
  let activePath: string | null = null;

  subs.push(
    EditorService.registerEditorContribution((ed) => {
      const a = ed.onDidChangeCursorPosition((e) => {
        const path = EditorService.activePath;
        if (!path || navigating) {
          if (path) { current = snapshot(path, e.position.lineNumber, e.position.column); stable = current; }
          return;
        }
        const here = snapshot(path, e.position.lineNumber, e.position.column);
        if (stable && normalizeKey(stable.path) === normalizeKey(path) && Math.abs(stable.line - here.line) > JUMP_LINES) pushBack(stable);
        current = here;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => (stable = current), 400);
        if (!stable) stable = here;
      });
      const b = ed.onDidChangeModelContent((e) => {
        const path = EditorService.activePath;
        const pos = ed.getPosition();
        if (!path || !pos || e.isFlush) return;
        const loc = snapshot(path, pos.lineNumber, pos.column);
        const s = useNav.getState();
        useNav.setState({ edits: cap([...s.edits.filter((x) => normalizeKey(x.path) !== normalizeKey(path)), loc]), recentEdited: mruPush(s.recentEdited, path) });
      });
      return { dispose: () => (a.dispose(), b.dispose()) };
    }),
    EditorService.onDidChangeActive((ev) => {
      if (!ev) return;
      const s = useNav.getState();
      useNav.setState({ recentFiles: mruPush(s.recentFiles, ev.path) });
      if (activePath && normalizeKey(activePath) !== normalizeKey(ev.path) && !navigating && current && normalizeKey(current.path) === normalizeKey(activePath)) pushBack(current);
      activePath = ev.path;
      const pos = EditorService.activeEditor?.getPosition();
      current = snapshot(ev.path, pos?.lineNumber ?? 1, pos?.column ?? 1);
      stable = current;
    }),
  );
  return () => subs.forEach((d) => (typeof d === 'function' ? d() : d.dispose()));
}

export function hydrateNav(): Promise<void> {
  return persistStore<NavState, Pick<NavState, 'recentFiles' | 'recentEdited'>>(
    useNav,
    'nav.recent',
    (s) => ({ recentFiles: s.recentFiles, recentEdited: s.recentEdited }),
    (saved) => ({ recentFiles: saved.recentFiles ?? [], recentEdited: saved.recentEdited ?? [] }),
  );
}
