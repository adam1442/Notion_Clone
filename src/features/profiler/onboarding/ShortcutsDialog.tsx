import { Dialog } from '@/ui/Dialog';
import { GUIDE } from '../strings.guide';

const T = GUIDE.shortcuts;

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  return (
    <Dialog open={open} title={T.title} onClose={onClose} buttons={[{ id: 'close', label: T.close, primary: true, onClick: onClose }]} width={460}>
      <table className="kp-keys"><tbody>{T.rows.map(([k, d]) => <tr key={k}><th scope="row"><kbd className="kp-kbd">{k}</kbd></th><td>{d}</td></tr>)}</tbody></table>
    </Dialog>
  );
}
