import { UiIcon } from '@/ui/icons/UiIcon';
import type { Outcome } from './types';

/** not run ○ · running spinner · passed ✓ · failed ✗ · skipped ⊘ */
export function StatusIcon({ outcome, size = 13 }: { outcome: Outcome; size?: number }) {
  switch (outcome) {
    case 'passed': return <UiIcon name="success" size={size} className="tests-ok" />;
    case 'failed': return <UiIcon name="error" size={size} className="tests-bad" />;
    case 'running': case 'queued': return <span className="tests-spin" style={{ width: size - 2, height: size - 2 }} aria-label="running" />;
    case 'skipped': return <span className="tests-skip" style={{ fontSize: size }} aria-label="skipped">⊘</span>;
    default: return <span className="tests-none" style={{ width: size - 3, height: size - 3 }} aria-label="not run" />;
  }
}
