import { DiffOverlay } from '@/features/editor/ui/DiffOverlay';
import { BranchesPopupHost } from './ui/BranchesPopup';

/** Mounted once in App: Branches popup + full-window diff viewer. */
export function GitHost() {
  return (
    <>
      <BranchesPopupHost />
      <DiffOverlay />
    </>
  );
}
