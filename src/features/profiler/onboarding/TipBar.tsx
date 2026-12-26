import { useEffect, useState } from 'react';
import { Button } from '@/ui/Button';
import { GUIDE } from '../strings.guide';
import { loadTips, pickTip, saveTips } from './tips';

/** One tip per visit (no timers); "Next" and "Dismiss" are remembered. */
export function TipBar() {
  const [state, setState] = useState(loadTips);
  const [current, setCurrent] = useState(() => pickTip(state));
  // The next visit starts with the following tip.
  useEffect(() => { if (current) saveTips({ ...state, index: current.index + 1 }); }, [state, current]);
  if (!current) return null;
  const show = (dismissed: string[]): void => {
    const next = { ...state, dismissed };
    setState(next);
    setCurrent(pickTip(next, current.index + 1));
    saveTips({ ...next, index: current.index + 1 });
  };
  return (
    <div className="kp-tip">
      <span className="kp-tip-text"><b>{GUIDE.tips.label}:</b> {current.tip.text}</span>
      <Button size="sm" variant="ghost" onClick={() => show(state.dismissed)}>{GUIDE.tips.next}</Button>
      <Button size="sm" variant="ghost" onClick={() => show([...state.dismissed, current.tip.id])}>{GUIDE.tips.dismiss}</Button>
    </div>
  );
}
