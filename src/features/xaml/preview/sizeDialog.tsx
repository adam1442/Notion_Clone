import { useState } from 'react';
import { showDialog } from '@/features/project/dialogs';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';

function SizeBody({ w, h, onChange }: { w: string; h: string; onChange(w: string, h: string): void }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <Input value={w} onChange={(e) => onChange(e.target.value, h)} aria-label="Width" autoFocus />
      <span>×</span>
      <Input value={h} onChange={(e) => onChange(w, e.target.value)} aria-label="Height" />
      <span style={{ color: 'var(--text-2)' }}>DIPs</span>
    </div>
  );
}

function SizeDialog({ w0, h0, close }: { w0: number; h0: number; close(v: [number, number] | undefined): void }) {
  const [w, setW] = useState(String(w0));
  const [h, setH] = useState(String(h0));
  const nw = Math.round(Number(w));
  const nh = Math.round(Number(h));
  const valid = nw >= 16 && nh >= 16 && nw <= 4096 && nh <= 4096;
  return (
    <Dialog open title="Custom preview size" width={380} onClose={() => close(undefined)} buttons={[{ id: 'no', label: 'Cancel', onClick: () => close(undefined) }, { id: 'ok', label: 'OK', primary: true, disabled: !valid, onClick: () => close([nw, nh]) }]}>
      <SizeBody w={w} h={h} onChange={(a, b) => { setW(a); setH(b); }} />
      {!valid && <p style={{ color: '#e5534b', margin: '8px 0 0' }}>Enter 16 – 4096 for both values.</p>}
    </Dialog>
  );
}

export function promptSize(w: number, h: number): Promise<[number, number] | undefined> {
  return showDialog<[number, number] | undefined>((close) => <SizeDialog w0={w} h0={h} close={close} />);
}
