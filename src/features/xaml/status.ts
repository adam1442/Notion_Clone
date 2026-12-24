import { create } from 'zustand';
import { normalizeKey } from '@/platform/path';

/** Per-document notes shown in the status bar (“XAML: highlighting only”, “Avalonia: limited support”, …) and their tooltips. */
export const useXamlStatus = create<{ notes: Record<string, string>; details: Record<string, string> }>(() => ({ notes: {}, details: {} }));

export function setXamlNote(path: string, note: string, detail = ''): void {
  const key = normalizeKey(path);
  const cur = useXamlStatus.getState();
  if ((cur.notes[key] ?? '') === note && (cur.details[key] ?? '') === detail) return;
  const notes = { ...cur.notes };
  const details = { ...cur.details };
  if (note) notes[key] = note;
  else delete notes[key];
  if (detail) details[key] = detail;
  else delete details[key];
  useXamlStatus.setState({ notes, details });
}
