import { useEffect, useState } from 'react';
import { StatusText } from '@/shell/StatusBar';
import { docKey, getDoc, useDocs } from '@/features/editor/service/documents';
import { getMonaco } from '@/features/editor/monaco/loader';
import { useGroups } from '@/features/editor/service/groupsStore';
import { menuSeparator, showMenuBelow } from '@/ui/menuStore';
import { useDiagConfig } from '../config';
import { highlightMenuItems } from '../highlightMenu';
import { useHighlightLevels } from '../highlightLevel';
import { HIGHLIGHT_LABELS } from '../types';

interface Counts { e: number; w: number; s: number }
const ZERO: Counts = { e: 0, w: 0, s: 0 };

/** Counts of the markers actually shown in the editor (post-pipeline, so hidden categories are not counted). */
function useModelCounts(uri: string | null): Counts {
  const [c, setC] = useState<Counts>(ZERO);
  useEffect(() => {
    const monaco = getMonaco();
    if (!uri || !monaco) return setC(ZERO);
    const resource = monaco.Uri.parse(uri);
    const compute = (): void => {
      const n: Counts = { e: 0, w: 0, s: 0 };
      for (const m of monaco.editor.getModelMarkers({ resource })) {
        const tagged = !!m.tags?.length;
        if (m.severity === 8) n.e++;
        else if (m.severity === 4) n.w++;
        else if (!tagged) n.s++;
      }
      setC((p) => (p.e === n.e && p.w === n.w && p.s === n.s ? p : n));
    };
    compute();
    const d = monaco.editor.onDidChangeMarkers((uris) => { if (uris.some((u) => u.toString() === resource.toString())) compute(); });
    return () => d.dispose();
  }, [uri]);
  return c;
}

/** Status bar: “⛔ 2 ⚠ 5 💡 3” + highlighting level of the active file (click = level menu). */
export function HighlightLevelWidget() {
  const path = useGroups((s) => s.groups[s.focused]?.active ?? null);
  const doc = useDocs((s) => (path ? s.docs[docKey(path)] : undefined));
  const cfg = useDiagConfig();
  const levels = useHighlightLevels((s) => s.levels);
  const live = path && doc ? getDoc(path) : undefined;
  const uri = live ? live.model.uri.toString() : null;
  const counts = useModelCounts(uri);
  if (!path || !doc || !uri) return null;
  const level = levels[uri] ?? cfg.defaultLevel;
  const text = `⛔ ${counts.e}  ⚠ ${counts.w}  💡 ${counts.s}`;
  return (
    <StatusText
      tooltip={`Highlighting level: ${HIGHLIGHT_LABELS[level]} — click to change`}
      onClick={(e) => showMenuBelow(e.currentTarget, [{ id: 'sum', label: text, disabled: true }, menuSeparator('sum-sep'), ...highlightMenuItems(path)])}
    >
      {text}
      {level === 'all' ? '' : ` · ${level === 'errors' ? 'Errors only' : 'Syntax only'}`}
    </StatusText>
  );
}
