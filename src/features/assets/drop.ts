import { EditorService } from '@/features/editor/service/EditorService';
import { ASSET_MIME, imageTag, insertIntoXaml, packUri, relUri } from './assetActions';
import { projectService } from '@/features/project/projectService';

export interface AssetDragPayload { rel: string; projectPath: string; assembly: string }

const isXaml = (p: string | null): boolean => !!p && /\.(xaml|axaml)$/i.test(p);

/** Source string for the XAML file that receives the asset: `/rel` in the same project, pack URI across projects. */
export function sourceForPayload(xamlPath: string, d: AssetDragPayload): string {
  const owner = projectService.getProjectForFile(xamlPath);
  return !owner || owner.path.toLowerCase() === d.projectPath.toLowerCase() ? relUri(d) : packUri(d, d.assembly);
}

/**
 * Drop of an asset row onto the XAML editor body. Installed while the Assets window is mounted and removed with it;
 * Monaco's own drop handling is bypassed (capture phase) only for our private MIME type.
 */
export function installAssetDrop(): () => void {
  const over = (e: DragEvent): void => {
    if (!e.dataTransfer?.types.includes(ASSET_MIME)) return;
    if (!(e.target as Element | null)?.closest?.('.kk-editor-body')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  const drop = (e: DragEvent): void => {
    const raw = e.dataTransfer?.getData(ASSET_MIME);
    if (!raw || !(e.target as Element | null)?.closest?.('.kk-editor-body')) return;
    const path = EditorService.activePath;
    const ed = EditorService.activeEditor;
    if (!ed || !isXaml(path)) return;
    e.preventDefault();
    e.stopPropagation();
    let d: AssetDragPayload;
    try { d = JSON.parse(raw) as AssetDragPayload; } catch { return; }
    const t = ed.getTargetAtClientPoint(e.clientX, e.clientY);
    const at = t?.position ? { lineNumber: t.position.lineNumber, column: t.position.column } : undefined;
    insertIntoXaml(imageTag(sourceForPayload(path as string, d)), at);
  };
  document.addEventListener('dragover', over, true);
  document.addEventListener('drop', drop, true);
  return () => { document.removeEventListener('dragover', over, true); document.removeEventListener('drop', drop, true); };
}
