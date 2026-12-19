import { useEffect } from 'react';
import { executeAction } from '@/actions/registry';
import { platform } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { writeClipboard } from '@/ui/clipboard';
import { basename } from '@/platform/path';
import { PreviewCanvas } from './Canvas';
import { PreviewToolbar } from './Toolbar';
import { previewController } from './controller';
import { previewHost } from './hostClient';
import { usePreviewHost } from './hostStore';
import { elementLabel, usePreview } from './store';
import './preview.css';

function Empty() {
  const path = usePreview((s) => s.path);
  const status = usePreview((s) => s.status);
  const image = usePreview((s) => s.image);
  const notice = usePreview((s) => s.notice);
  const error = usePreview((s) => s.error);
  const host = usePreviewHost();
  if (image && status !== 'idle') return null;
  const bad = host.state === 'missing' || host.state === 'runtimeMissing' || host.state === 'failed' || host.state === 'disabled';
  return (
    <div className="xp-empty">
      {!path ? (
        <>
          <div>Open a .xaml file to preview it.</div>
          <button className="btn" onClick={() => void executeAction('xaml.preview.open')}>Preview the active XAML</button>
        </>
      ) : bad ? (
        <>
          <strong style={{ color: 'var(--text)' }}>{host.state === 'runtimeMissing' ? '.NET Desktop Runtime missing' : host.state === 'missing' ? 'Preview host not found' : host.state === 'disabled' ? 'Preview disabled' : 'Preview host failed'}</strong>
          <pre>{host.message}</pre>
          {host.help?.command && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
              <code className="xp-cmd">{host.help.command}</code>
              <button className="btn" onClick={() => void writeClipboard(host.help?.command ?? '')}>Copy command</button>
              {host.help.url && <button className="btn" onClick={() => void platform().system.openExternal(host.help?.url ?? '')}>Download page</button>}
            </div>
          )}
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn" onClick={() => void previewHost.restart()}>Retry</button>
            <button className="btn" onClick={() => void executeAction('settings.open', { page: 'xaml.preview.hostPath' })}>Settings</button>
          </div>
        </>
      ) : status === 'error' ? (
        <pre>{error?.message}</pre>
      ) : status === 'offline' ? (
        <>
          <div>{notice ?? 'The preview host is not available.'}</div>
          <button className="btn" onClick={() => void previewController.refresh('manual')}>Retry</button>
        </>
      ) : (
        <div>Rendering…</div>
      )}
    </div>
  );
}

function Problems() {
  const error = usePreview((s) => s.error);
  const warnings = usePreview((s) => s.warnings);
  const path = usePreview((s) => s.path);
  const notice = usePreview((s) => s.notice);
  const csproj = usePreview((s) => s.buildCsproj);
  if (!error && !warnings.length && !notice) return null;
  const go = (line?: number, col?: number): void => {
    if (path && line) void EditorService.openFile(path, { line, column: col ?? 1 });
  };
  return (
    <div className="xp-list" role="list">
      {error && (
        <>
          <h4>Errors</h4>
          <div className="xp-item" data-k="err" role="listitem" onClick={() => go(error.line, error.col)} title="Go to source">
            <span className="loc">{error.line ? `${path ? basename(path) : ''}:${error.line}:${error.col ?? 1}` : error.kind}</span>
            <span className="msg">{error.message}</span>
          </div>
        </>
      )}
      {(notice || csproj) && (
        <div className="xp-item" data-k="warn" style={{ cursor: 'default' }}>
          <span className="msg">{notice}</span>
          {csproj && <button className="btn" onClick={() => void previewController.buildThenPreview()}>Build then preview</button>}
        </div>
      )}
      {warnings.length > 0 && (
        <>
          <h4>Warnings ({warnings.length})</h4>
          {warnings.slice(0, 200).map((w, i) => {
            const m = /(?:line\s+|\()(\d+)(?:[,:]\s*(?:col(?:umn)?\s*)?(\d+))?/i.exec(w);
            return (
              <div key={i} className="xp-item" data-k="warn" role="listitem" onClick={() => m && go(Number(m[1]), m[2] ? Number(m[2]) : 1)} style={{ cursor: m ? 'pointer' : 'default' }}>
                <span className="msg">{w}</span>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

function Footer() {
  const image = usePreview((s) => s.image);
  const elapsed = usePreview((s) => s.elapsedMs);
  const index = usePreview((s) => s.index);
  const sel = usePreview((s) => s.selectedUid ?? s.caretUid);
  const pid = usePreviewHost((h) => h.pid);
  if (!image) return null;
  return (
    <div className="xp-foot">
      <span>{image.rootType} {Math.round(image.layoutWidth)}×{Math.round(image.layoutHeight)} DIP</span>
      <span>{image.pixelWidth}×{image.pixelHeight} px @ {Math.round(image.scale * 100)} %</span>
      {elapsed !== undefined && <span>{elapsed} ms</span>}
      {sel && index?.byUid.get(sel) && <span>▸ {elementLabel(index.byUid.get(sel))}</span>}
      <span style={{ flex: 1 }} />
      {pid ? <span>host pid {pid}</span> : null}
    </div>
  );
}

/** Shared body of the tool window and the split pane. Mounting it starts the controller; unmounting stops everything. */
export function PreviewView({ compact }: { compact?: boolean }) {
  useEffect(() => previewController.attachView(), []);
  return (
    <div className="xp">
      <PreviewToolbar compact={compact} />
      <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <PreviewCanvas />
        <Empty />
      </div>
      <Problems />
      <Footer />
    </div>
  );
}
