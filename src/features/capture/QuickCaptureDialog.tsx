import { useT } from '@/i18n/useT';
import { useUiStore } from '@/store/uiStore';
import { useWorkflowStore } from '@/store/workflowStore';
import { Dialog } from '@/ui/Dialog';
import { CaptureForm } from './CaptureForm';
import { saveCapture } from './saveCapture';

/** In-app host for the capture form (Mod+Shift+N). Phase 7 renders `CaptureForm` in its own window instead. */
export default function QuickCaptureDialog() {
  const t = useT();
  const open = useWorkflowStore((s) => s.captureOpen);
  const setOpen = useWorkflowStore((s) => s.setCaptureOpen);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Content title={t('capture.title')} description={t('capture.placeholder')} closeLabel={t('common.close')} size="sm" hideDescription>
        <CaptureForm
          onSubmit={saveCapture}
          onDone={() => {
            setOpen(false);
            useUiStore.getState().pushToast({ key: 'capture.saved', tone: 'success' });
          }}
        />
      </Dialog.Content>
    </Dialog.Root>
  );
}
