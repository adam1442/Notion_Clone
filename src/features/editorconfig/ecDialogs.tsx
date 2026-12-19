import { useState } from 'react';
import { showDialog } from '@/features/project/dialogs';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';

export interface PromptOptions {
  title: string;
  label: string;
  initial?: string;
  ok?: string;
  suggestions?: readonly string[];
  validate?(v: string): string | null;
}

/** Small text prompt with optional one-click suggestions (used for globs, rule names, diagnostic ids). */
export function promptText(o: PromptOptions): Promise<string | undefined> {
  return showDialog<string>((close) => <PromptBody o={o} close={close} />);
}

function PromptBody({ o, close }: { o: PromptOptions; close(v?: string): void }) {
  const [v, setV] = useState(o.initial ?? '');
  const err = !v.trim() ? 'Enter a value' : o.validate?.(v.trim()) ?? null;
  const go = (): void => { if (!err) close(v.trim()); };
  return (
    <Dialog open title={o.title} width={440} onClose={() => close()} buttons={[{ id: 'c', label: 'Cancel', onClick: () => close() }, { id: 'ok', label: o.ok ?? 'OK', primary: true, disabled: !!err, onClick: go }]}>
      <div className="ec-dlg">
        <label>{o.label}</label>
        <Input autoFocus value={v} invalid={!!err && v.length > 0} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go(); }} aria-label={o.label} />
        {err && v.length > 0 && <span className="ec-err">{err}</span>}
        {o.suggestions && (
          <div className="ec-chips">
            {o.suggestions.map((s) => <button key={s} type="button" className="ec-chip" onClick={() => setV(s)}>{s}</button>)}
          </div>
        )}
      </div>
    </Dialog>
  );
}
