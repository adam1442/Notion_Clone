import { create } from 'zustand';
import { normalizeKey } from '@/platform/path';

/** Per-document notes shown in the status bar (“XAML: highlighting only”, “Avalonia: limited support”, …). */
export const useXamlStatus = create<{ notes: Record<string, string> }>(() => ({ notes: {} }));

export function setXamlNote(path: string, note: string): void {
  const key = normalizeKey(path);
  const cur = useXamlStatus.getState().notes;
  if ((cur[key] ?? '') === note) return;
  const next = { ...cur };
  if (note) next[key] = note;
  else delete next[key];
  useXamlStatus.setState({ notes: next });
}
