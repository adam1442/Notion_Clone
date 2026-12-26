import { executeAction } from '@/actions/registry';
import { Button } from '@/ui/Button';
import { GUIDE } from '../strings.guide';
import { TOUR_LENGTH, useTour } from './tourStore';

const T = GUIDE.tour;

/** Non-modal card; the control it talks about is outlined by `.kp-root[data-tour=…]` in polish.css. */
export function Tour() {
  const step = useTour((s) => s.step);
  if (step === null) return null;
  const { next, back, close } = useTour.getState();
  const s = T.steps[step];
  const last = step === TOUR_LENGTH - 1;
  return (
    <aside className="kp-tour" role="dialog" aria-label={T.title} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      <span className="kp-muted">{T.step(step + 1, TOUR_LENGTH)}</span>
      <div aria-live="polite"><b>{s.title}</b><p>{s.text}</p></div>
      <div className="kp-row">
        <Button size="sm" variant="primary" onClick={next}>{last ? T.done : T.next}</Button>
        {step > 0 && <Button size="sm" onClick={back}>{T.back}</Button>}
        {last && <Button size="sm" onClick={() => { close(); void executeAction('profiler.playground'); }}>{T.playground}</Button>}
        {!last && <Button size="sm" variant="ghost" onClick={close}>{T.skip}</Button>}
      </div>
    </aside>
  );
}
