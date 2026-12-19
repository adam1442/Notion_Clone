import { useTrust } from './trustCore';

/** Status bar badge: only rendered while a folder is open in Restricted Mode. */
export default function TrustStatusWidget() {
  const restricted = useTrust((s) => !s.trusted && s.reason === 'restricted');
  if (!restricted) return null;
  return (
    <button
      type="button"
      className="btn btn-ghost"
      style={{ padding: '0 8px', height: '100%', color: 'var(--warn, #a96a00)' }}
      data-tooltip="Restricted Mode — building, running, terminals and language services are disabled. Click to trust this workspace."
      onClick={() => void import('./trustFlow').then((m) => m.trustCurrentWorkspace())}
    >
      Restricted Mode
    </button>
  );
}
