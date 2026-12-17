import { EditorService } from '@/features/editor/service/EditorService';
import { attachBlame } from './blame';
import { attachConflicts } from './conflicts';
import { attachGutter } from './gutter';

/** Gutter markers, blame column / inline blame and conflict widgets for every Monaco editor instance. */
export function registerEditorIntegration(): void {
  EditorService.registerEditorContribution((ed, monaco) => {
    const parts = [attachGutter(ed, monaco), attachBlame(ed, monaco), attachConflicts(ed, monaco)];
    return { dispose: () => parts.forEach((p) => p.dispose()) };
  });
}
