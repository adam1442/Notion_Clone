import { useGroups } from '@/features/editor/service/groupsStore';
import { normalizeKey } from '@/platform/path';
import { useXamlStatus } from './status';

/** Status-bar note for XAML documents; renders nothing for every other file. */
export function XamlStatusNote() {
  const path = useGroups((s) => s.groups[s.focused]?.active ?? null);
  const note = useXamlStatus((s) => (path ? s.notes[normalizeKey(path)] : undefined));
  const detail = useXamlStatus((s) => (path ? s.details[normalizeKey(path)] : undefined));
  const text = path && path.toLowerCase().endsWith('.axaml') ? 'Avalonia: limited support' : note;
  if (!text) return null;
  return (
    <span data-tooltip={detail ?? 'XAML language support'} style={{ padding: '0 8px', opacity: 0.85, whiteSpace: 'nowrap' }}>
      {text}
    </span>
  );
}
