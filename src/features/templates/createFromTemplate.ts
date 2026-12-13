import { newId } from '@/core/model/ids';
import { buildTemplate, type TemplateId } from '@/core/templates/templates';
import { createTranslator, type MessageKey } from '@/i18n';
import { lastRootOrder, persistBundle } from '@/features/io/applyBundle';
import { generateKeyBetween } from '@/core/lib/fractionalIndex';
import { useSettingsStore } from '@/store/settingsStore';
import type { ID } from '@/core/model/types';

/** Instantiates a localised template at the end of the root level and returns the id to open. */
export async function createFromTemplate(id: TemplateId): Promise<ID> {
  const translate = createTranslator(useSettingsStore.getState().language);
  const { bundle, rootId } = buildTemplate(id, {
    now: Date.now(),
    makeId: newId,
    parentId: null,
    order: generateKeyBetween(lastRootOrder(), null),
    // core/templates only knows key *strings*; templates.test.ts proves they all exist.
    t: (key) => translate(key as MessageKey),
  });
  await persistBundle(bundle);
  return rootId;
}
