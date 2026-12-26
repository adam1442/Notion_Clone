import type { ExplainTopic } from '../../store/uiStore';
import { CPU } from '../../strings.cpu';

/** Topics for the "Explain this view" drawer. `illustration` selects the tiny inline SVG (ui/kit/illustrations.tsx). */
export const EXPLAIN: Record<'hotspots' | 'calltree' | 'flame', ExplainTopic> = {
  hotspots: { id: 'cpu.hotspots', ...CPU.explain.hotspots, illustration: 'hotspots' },
  calltree: { id: 'cpu.calltree', ...CPU.explain.calltree, illustration: 'calltree' },
  flame: { id: 'cpu.flame', ...CPU.explain.flame, illustration: 'flame' },
};
