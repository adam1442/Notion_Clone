// Bar above an editor: "Preview" for fragment shaders, navigation for SPIR-V views.
import { EditorService } from '@/features/editor/service/EditorService';
import { getDocState, useDocs } from '@/features/editor/service/documents';
import { Button } from '@/ui/Button';
import { isShaderToy } from '../../preview/source';
import { inferStage } from '../../engine/stage';
import { showPreview } from './preview';
import { linkOf, revealSourceLine } from './views';
import '../glsl.css';

export function ShaderBar({ path }: { path: string }) {
  // Re-rendered when the document is saved or its dirty state changes, not on every key.
  useDocs((s) => s.docs);
  const language = getDocState(path)?.languageId;
  if (language === 'spirv-asm') {
    const link = linkOf(path);
    if (!link) return null;
    return (
      <div className="glsl-bar">
        <span>SPIR-V of {EditorService.relativePath(link.sourcePath)}</span>
        <Button
          size="sm"
          onClick={() => void revealSourceLine(path, EditorService.activeEditor?.getPosition()?.lineNumber ?? 1)}
        >
          Go to source line
        </Button>
      </div>
    );
  }
  if (language !== 'glsl') return null;
  const text = EditorService.getDocument(path)?.model.getValue() ?? '';
  if (inferStage(path, text).stage !== 'fragment' && !isShaderToy(text)) return null;
  return (
    <div className="glsl-bar">
      <Button size="sm" onClick={() => showPreview()}>
        Preview
      </Button>
    </div>
  );
}
