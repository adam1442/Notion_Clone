import { useEffect, useState } from 'react';
import { DebugSession } from './session';
import { useDebug } from './state';
import { VarRow } from './VariableTree';

const PAGE = 100;
const IDENT = /^[\p{L}_][\p{L}\p{N}_]*$/u;
/** Lazy children of an evaluation result (the root row is the tip header). Shares the Variables tree row component. */
export function TipTree({ reference, expr }: { reference: number; expr: string }) {
  const children = useDebug((s) => s.variables[reference]);
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => { if (!children) void DebugSession.variables(reference); }, [reference, children]);
  if (!children) return <div className="debug-dim debug-tip-pad">Loading…</div>;
  if (!children.length) return <div className="debug-dim debug-tip-pad">No members</div>;
  return (
    <div role="tree" data-vr-root="">
      {children.slice(0, limit).map((k, i) => {
        const evaluateName = k.evaluateName ?? (k.name.startsWith('[') ? `${expr}${k.name}` : IDENT.test(k.name) ? `${expr}.${k.name}` : undefined);
        return <VarRow key={`${k.name}:${i}`} name={k.name} value={k.value} type={k.type} reference={k.variablesReference} evaluateName={evaluateName} parentRef={reference} />;
      })}
      {children.length > limit && <button className="debug-row" onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, children.length - limit)} more of {children.length - limit} remaining…</button>}
    </div>
  );
}
