import { memo } from 'react';
import { getDoc } from '@/features/editor/service/documents';
import { useGroups } from '@/features/editor/service/groupsStore';
import { describeTarget } from '../editor/targets';
import { useShaderStatus } from './statusStore';
import { chooseTarget } from './targetPicker';

/** Status-bar widget: shown only while a GLSL document is active. A button, so Tab and Enter work. */
export const TargetWidget = memo(function TargetWidget() {
  const path = useGroups((s) => s.groups[s.focused]?.active ?? null);
  const uri = path ? getDoc(path)?.model.uri.toString() : undefined;
  const status = useShaderStatus((s) => (uri ? s.byUri[uri] : undefined));
  if (!path || !status) return null;
  const counts = [status.errors ? `✖ ${status.errors}` : '', status.warnings ? `⚠ ${status.warnings}` : ''].filter(Boolean).join(' ');
  return (
    <button type="button" className="glsl-target-widget" title="Shader target — click to change" aria-label={`Shader target: ${describeTarget(status.target)}. ${status.errors} errors, ${status.warnings} warnings.`} onClick={() => void chooseTarget(path)}>
      {describeTarget(status.target)}
      {counts && <span className="glsl-target-counts">{counts}</span>}
    </button>
  );
});
