import { appendCapture, type CaptureKind } from '@/core/capture/capture';
import { settingsRepo } from '@/core/repo/settingsRepo';
import { applyPageContent } from '@/features/editor/liveEditors';
import { translate } from '@/i18n';
import { useSettingsStore } from '@/store/settingsStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

const INBOX_KEY = 'capture.inboxId';

/**
 * Appends a capture to the Inbox page, creating it on first use (a root page remembered in the settings table,
 * so renaming or moving it is fine). Goes through `applyPageContent`: if the Inbox is open in an editor, the
 * editor receives the change instead of overwriting it on its next autosave.
 */
export async function saveCapture(text: string, kind: CaptureKind): Promise<void> {
  const workspace = useWorkspaceStore.getState();
  const storedId = await settingsRepo.get(INBOX_KEY);
  let inbox = typeof storedId === 'string' ? workspace.pages[storedId] : undefined;
  if (!inbox || inbox.archivedAt !== null) {
    inbox = workspace.createPage(null, {
      title: translate(useSettingsStore.getState().language, 'capture.inbox'),
      icon: '📥',
    });
    await settingsRepo.set(INBOX_KEY, inbox.id);
  }
  await applyPageContent(inbox.id, appendCapture(inbox.content, text, kind));
}
