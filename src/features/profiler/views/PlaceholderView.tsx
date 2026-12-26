import { Button } from '@/ui/Button';
import { useProfilerUi, type ViewId } from '../store/uiStore';
import { UI } from '../strings.ui';
import { EmptyState, type KpIconName } from '../ui/kit/kit';

const ICON: Record<string, KpIconName> = { cpu: 'cpu', memory: 'memory', gc: 'gc', events: 'events', threads: 'threads', freezes: 'freezes', insights: 'insights' };

/** Views that Agents 08/09/10 fill in. They already receive the shared time range through `useTimeRange`. */
export default function PlaceholderView({ id }: { id: ViewId }) {
  const setView = useProfilerUi((s) => s.setView);
  return (
    <div className="kp-scroll">
      <EmptyState icon={ICON[id] ?? 'info'} title={UI.rail[id]} text={UI.placeholder.text} action={<Button onClick={() => setView('overview')}>{UI.placeholder.goOverview}</Button>} />
    </div>
  );
}
