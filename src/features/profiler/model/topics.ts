import type { ExplainTopic } from '../store/uiStore';
import { UI } from '../strings.ui';

/** Texts of the "Explain this" drawer (What happened / Why it matters / How to fix). */
export const TOPICS = {
  gc: { id: 'gc', title: 'Garbage collection (GC)', ...UI.explain.gc },
  freeze: { id: 'freeze', title: 'UI freezes', ...UI.explain.freeze },
  exceptions: { id: 'exceptions', title: 'Exceptions', ...UI.explain.exceptions },
  cpu: { id: 'cpu', title: 'CPU usage', ...UI.explain.cpu },
  memory: { id: 'memory', title: 'Memory', ...UI.explain.memory },
  quality: { id: 'quality', title: 'Data quality', ...UI.explain.quality },
} satisfies Record<string, ExplainTopic>;
