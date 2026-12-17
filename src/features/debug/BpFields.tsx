import { useEffect, useState } from 'react';
import { support, useCurrentCaps } from './state';

/** Text input that commits on blur/Enter, so a breakpoint is not re-sent to the adapter on every keystroke. */
export function CommitInput({ value, onCommit, placeholder, label }: { value: string; onCommit(v: string): void; placeholder?: string; label: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = (): void => { if (text !== value) onCommit(text); };
  return <input aria-label={label} value={text} placeholder={placeholder} dir="auto" spellCheck={false} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); commit(); } }} />;
}
export interface BpLike { enabled: boolean; condition?: string; hitCondition?: string; logMessage?: string }
/**
 * Edit form shared by the gutter popup and the Breakpoints window. Each field is shown only when the adapter reported
 * the capability (or none has been seen yet, in which case a hint explains that support is confirmed on start).
 */
export function BpFields({ bp, onChange, allowLog = true }: { bp: BpLike; onChange(changes: Partial<BpLike>): void; allowLog?: boolean }) {
  const caps = useCurrentCaps();
  const cond = support(caps, 'supportsConditionalBreakpoints'); const hit = support(caps, 'supportsHitConditionalBreakpoints'); const log = support(caps, 'supportsLogPoints');
  const logMode = bp.logMessage !== undefined;
  const unknown = cond === 'unknown';
  return (
    <div className="bp-fields">
      <label className="check"><input type="checkbox" checked={bp.enabled} onChange={(e) => onChange({ enabled: e.target.checked })} /> Enabled</label>
      {allowLog && log !== 'no' && (
        <div role="radiogroup" aria-label="Action" style={{ display: 'flex', gap: 14 }}>
          <label className="check"><input type="radio" checked={!logMode} onChange={() => onChange({ logMessage: undefined })} /> Suspend</label>
          <label className="check"><input type="radio" checked={logMode} onChange={() => onChange({ logMessage: bp.logMessage ?? '' })} /> Log and continue</label>
        </div>
      )}
      {logMode && allowLog && log !== 'no' && (
        <label>Log message<CommitInput label="Log message" value={bp.logMessage ?? ''} onCommit={(v) => onChange({ logMessage: v })} placeholder="x = {x}, name = {user.Name}" />
          <span className="hint">{'{expression}'} is evaluated by the adapter; the message goes to the Debug Console and execution does not stop.</span></label>
      )}
      {cond !== 'no' && <label>Condition<CommitInput label="Condition" value={bp.condition ?? ''} onCommit={(v) => onChange({ condition: v.trim() || undefined })} placeholder="e.g. count > 10 && user != null" /></label>}
      {hit !== 'no' && <label>Hit count<CommitInput label="Hit count" value={bp.hitCondition ?? ''} onCommit={(v) => onChange({ hitCondition: v.trim() || undefined })} placeholder="e.g. >= 5 (syntax is adapter specific)" /></label>}
      {cond === 'no' && hit === 'no' && <span className="hint">This adapter reports no condition / hit count support.</span>}
      {log === 'no' && <span className="hint">Log points are not supported by this adapter, so they are hidden{bp.logMessage ? ' — this breakpoint has a log message and is NOT set' : ''}.</span>}
      {unknown && <span className="hint">Adapter capabilities are not known yet; unsupported fields are ignored (and log points are not set) once a session starts.</span>}
    </div>
  );
}
