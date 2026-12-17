import { useChordStatus } from './hotkeys';

/** Status-bar hint while a chord is pending ("Ctrl+K was pressed. Waiting for second keystroke…"). */
export function ChordStatus() {
  const pending = useChordStatus((s) => s.pending);
  return pending ? <span className="kk-chord" role="status">({pending}) was pressed. Waiting for second keystroke…</span> : null;
}
