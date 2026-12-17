import { useState } from 'react';
import { Checkbox } from '@/ui/Checkbox';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';

interface Props {
  name: string;
  email: string;
  close(v?: { name: string; email: string; global: boolean } | null): void;
}

/** Shown before the first commit when user.name / user.email are missing. */
export function IdentityDialog({ name, email, close }: Props) {
  const [n, setN] = useState(name);
  const [e, setE] = useState(email);
  const [g, setG] = useState(true);
  const valid = n.trim().length > 0 && /^\S+@\S+$/.test(e.trim());
  return (
    <Dialog open title="Git User Name and Email" width={460} onClose={() => close(null)} buttons={[
      { id: 'c', label: 'Cancel', onClick: () => close(null) },
      { id: 'ok', label: 'Set and Commit', primary: true, disabled: !valid, onClick: () => close({ name: n.trim(), email: e.trim(), global: g }) },
    ]}>
      <p className="git-hint">Git needs to know who you are before the first commit.</p>
      <label className="git-field"><span>Name</span><Input value={n} dir="auto" onChange={(ev) => setN(ev.target.value)} autoFocus /></label>
      <label className="git-field"><span>Email</span><Input value={e} onChange={(ev) => setE(ev.target.value)} /></label>
      <Checkbox checked={g} onChange={setG} label="Set globally (--global)" />
    </Dialog>
  );
}
