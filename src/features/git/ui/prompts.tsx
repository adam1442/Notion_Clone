import { useState, type ReactNode } from 'react';
import { showDialog } from '@/features/project/dialogs';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';

interface PromptOptions {
  title: string;
  label: string;
  initial?: string;
  okLabel?: string;
  placeholder?: string;
  validate?(v: string): string | null;
  extra?: ReactNode;
}

function PromptBody({ o, close }: { o: PromptOptions; close(v?: string | null): void }) {
  const [v, setV] = useState(o.initial ?? '');
  const err = o.validate ? o.validate(v.trim()) : v.trim() ? null : 'Required';
  return (
    <Dialog open title={o.title} onClose={() => close(null)} width={460} buttons={[
      { id: 'c', label: 'Cancel', onClick: () => close(null) },
      { id: 'ok', label: o.okLabel ?? 'OK', primary: true, disabled: !!err, onClick: () => close(v.trim()) },
    ]}>
      <label className="git-field">
        <span>{o.label}</span>
        <Input value={v} dir="auto" placeholder={o.placeholder} invalid={!!err && v.length > 0} onChange={(e) => setV(e.target.value)} autoFocus />
      </label>
      {err && v.length > 0 && <div className="git-error-text">{err}</div>}
      {o.extra}
    </Dialog>
  );
}

/** Single-line text prompt; resolves the trimmed text or null when cancelled. */
export function promptText(o: PromptOptions): Promise<string | null> {
  return showDialog<string | null>((close) => <PromptBody o={o} close={close} />).then((v) => v ?? null);
}
