import { Dialog } from '@/ui/Dialog';
import { useBreakpoints } from './breakpoints';
import { BpFields } from './BpFields';
import { useDebugUi } from './uiStore';

export default function EditBreakpointDialog() {
  const id = useDebugUi((s) => s.editBpId); const bp = useBreakpoints((s) => s.items.find((b) => b.id === id));
  const close = (): void => useDebugUi.getState().editBreakpoint(undefined);
  if (!bp) return null;
  return (
    <Dialog open title={`Edit Breakpoint — ${bp.path.split(/[\\/]/).pop()}:${bp.line}`} onClose={close} width={460} buttons={[
      { id: 'remove', label: 'Remove', onClick: () => { useBreakpoints.getState().remove([bp.id]); close(); } },
      { id: 'done', label: 'Done', primary: true, onClick: close },
    ]}>
      <BpFields bp={bp} onChange={(c) => useBreakpoints.getState().update(bp.id, { ...c, verified: false })} />
    </Dialog>
  );
}
