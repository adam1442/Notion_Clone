import { setSetting } from '@/features/settings/api';
import { useEffect } from 'react';
import { executeAction } from '@/actions/registry';
import { platform } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { writeClipboard } from '@/ui/clipboard';
import { basename } from '@/platform/path';
import { PreviewCanvas } from './Canvas';
import { Crumbs } from './Crumbs';
import { PreviewToolbar } from './Toolbar';
import { previewHost } from './hostClient';
import { usePreviewHost } from './hostStore';
import type { Role } from './manager';
import { sessionManager } from './runtime';
import { compareRuntime } from './runtimeCheck';
import { useSession } from './sessions';
import { elementLabel, warningPosition } from './store';
import './preview.css';

/** Non-blocking: the host runs an older WPF than the project targets (WP-A.2). */
function RuntimeBanner() {
  const hostMajor = usePreviewHost((h) => h.wpfMajor);
  const target = usePreviewHost((h) => h.targetMajor);
  const v = compareRuntime(hostMajor, target);
  if (v.level !== 'older') return null;
  return (
    <div className="xp-banner" role="status">
      <span style={{ flex: 1 }}>{v.message}</span>
      {v.help?.url && <button className="btn" onClick={() => void platform().system.openExternal(v.help?.url ?? '')}>Fix</button>}
      {v.help?.command && <button className="btn" onClick={() => void writeClipboard(v.help?.command ?? '')} title={v.help.command}>Copy command</button>}
    </div>
  );
}

function Empty({ path }: { path: string | null }) {
  const status = useSession(path, (s) => s.status);
  const hasImage = useSession(path, (s) => !!s.image);
  const notice = useSession(path, (s) => s.notice);
  const error = useSession(path, (s) => s.error);
  const host = usePreviewHost();
  if (hasImage && status !== 'idle') return null;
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
          <strong style={{ color: 'var(--text)' }}>{host.state === 'runtimeMissing' ? `.NET ${usePreviewHost.getState().targetMajor ?? 8} Desktop Runtime missing` : host.state === 'missing' ? 'Preview host not found' : host.state === 'disabled' ? 'Preview disabled' : 'Preview host failed'}</strong>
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
            <button className="btn" onClick={() => void executeAction('xaml.preview.diagnostics')}>Diagnostics</button>
            <button className="btn" onClick={() => void executeAction('settings.open', { page: 'xaml.preview.hostPath' })}>Settings</button>
          </div>
        </>
      ) : status === 'error' ? (
        <pre>{error?.message}</pre>
      ) : status === 'offline' ? (
        <>
          <div>{notice ?? 'The preview host is not available.'}</div>
          <button className="btn" onClick={() => sessionManager.refresh(path, 'manual')}>Retry</button>
        </>
      ) : notice ? (
        <div>{notice}</div>
      ) : (
        <div>Rendering…</div>
      )}
    </div>
  );
}

const KIND_TITLE: Record<string, string> = {
  xml: 'XML syntax error', parse: 'XAML parse error', type: 'Unknown type / property', resource: 'Resource error', assembly: 'Assembly error', unsupported: 'Unsupported root element',
  timeout: 'Render timed out', oom: 'Out of memory', internal: 'Internal error', argument: 'Bad request', font: 'Font error', io: 'File error', host: 'Host error', offline: 'Host offline', cancelled: 'Cancelled',
};

function Problems({ path }: { path: string | null }) {
  const error = useSession(path, (s) => s.error);
  const warnings = useSession(path, (s) => s.warnings);
  const notice = useSession(path, (s) => s.notice);
  const csproj = useSession(path, (s) => s.buildCsproj);
  const status = useSession(path, (s) => s.status);
  const action = useSession(path, (s) => s.action);
  const paused = useSession(path, (s) => s.paused);
  const showError = error && status !== 'ok';
  if (!showError && !warnings.length && !notice && !action) return null;
  const go = (line?: number, col?: number): void => {
    if (path && line) void EditorService.openFile(path, { line, column: col ?? 1 });
  };
  const copyReport = (): void => void writeClipboard([`${error?.kind}: ${error?.message}`, error?.exceptionType ?? '', error?.detail ?? ''].filter(Boolean).join('\n'));
  return (
    <div className="xp-list" role="list">
      {showError && (
        <>
          <h4>{KIND_TITLE[error.kind] ?? 'Error'}</h4>
          <div className="xp-item" data-k="err" role="listitem" onClick={() => go(error.line, error.col)} title="Go to source">
            <span className="loc">{error.line ? `${path ? basename(path) : ''}:${error.line}:${error.col ?? 1}` : error.kind}</span>
            <span className="msg">{error.message}</span>
          </div>
          {(error.exceptionType || error.detail) && (
            <div className="xp-item" data-k="err" style={{ cursor: 'default' }}>
              <span className="loc">{error.exceptionType ?? error.kind}</span>
              <span className="msg" style={{ userSelect: 'text' }}>{error.detail ?? error.message}</span>
            </div>
          )}
          <div className="xp-item" style={{ cursor: 'default', gap: 6 }}>
            <button className="btn" onClick={copyReport}>Copy error</button>
            <button className="btn" onClick={() => void executeAction('xaml.preview.diagnostics')} title="Runs the host self-test and shows a copyable report (fonts, runtime, culture)">Copy diagnostic report…</button>
          </div>
        </>
      )}
      {action && path && (
        <div className="xp-item" data-k="warn" style={{ cursor: 'default', gap: 6 }}>
          <span className="msg">{action.text}</span>
          {action.kind === 'enable' && (
            <button className="btn" onClick={() => { setSetting('xaml.preview.loadAssemblies', true); sessionManager.refresh(path, 'manual'); }}>Load project assemblies</button>
          )}
          {action.kind === 'trust' && <button className="btn" onClick={() => sessionManager.refresh(path, 'manual')}>Confirm…</button>}
          {action.kind === 'build' && <button className="btn" onClick={() => void sessionManager.buildThenPreview(path)}>Build then preview</button>}
        </div>
      )}
      {(notice || csproj) && (
        <div className="xp-item" data-k="warn" style={{ cursor: 'default' }}>
          <span className="msg">{notice}</span>
          {paused && path && <button className="btn" onClick={() => sessionManager.refresh(path, 'manual')}>Retry</button>}
          {csproj && path && action?.kind !== 'build' && <button className="btn" onClick={() => void sessionManager.buildThenPreview(path)}>Build then preview</button>}
        </div>
      )}
      {warnings.length > 0 && (
        <>
          <h4>Warnings ({warnings.length})</h4>
          {warnings.slice(0, 200).map((w, i) => {
            const pos = warningPosition(w);
            return (
              <div key={i} className="xp-item" data-k="warn" role="listitem" onClick={() => pos && go(pos.line, pos.col)} style={{ cursor: pos ? 'pointer' : 'default' }} title={pos ? 'Go to source' : undefined}>
                <span className="msg">{w}</span>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

function Footer({ path }: { path: string | null }) {
  const image = useSession(path, (s) => s.image);
  const elapsed = useSession(path, (s) => s.elapsedMs);
  const index = useSession(path, (s) => s.index);
  const sel = useSession(path, (s) => s.selectedUid ?? s.caretUid);
  const kb = useSession(path, (s) => s.imageKb);
  const pid = usePreviewHost((h) => h.pid);
  if (!image) return null;
  return (
    <div className="xp-foot">
      <span>{image.rootType} {Math.round(image.layoutWidth)}×{Math.round(image.layoutHeight)} DIP</span>
      <span>{image.pixelWidth}×{image.pixelHeight} px @ {Math.round(image.scale * 100)} %</span>
      {elapsed !== undefined && <span>{elapsed} ms</span>}
      <span title="Encoded PNG size">{kb} KB</span>
      {sel && index?.byUid.get(sel) && <span>▸ {elementLabel(index.byUid.get(sel))}</span>}
      <span style={{ flex: 1 }} />
      {pid ? <span>host pid {pid}</span> : null}
    </div>
  );
}

/**
 * Shared body of the tool window and the split pane. It shows exactly ONE document's session (`path`); mounting attaches the view to that
 * session (the manager renders it), unmounting suspends it when it was the last view.
 */
export function PreviewView({ path, role, compact }: { path: string | null; role: Role; compact?: boolean }) {
  useEffect(() => (path ? sessionManager.attach(path, role) : undefined), [path, role]);
  return (
    <div className="xp" data-session={path ?? undefined}>
      <PreviewToolbar path={path} compact={compact} />
      <RuntimeBanner />
      {path && <Crumbs path={path} />}
      <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {path && <PreviewCanvas path={path} />}
        <Empty path={path} />
      </div>
      <Problems path={path} />
      <Footer path={path} />
    </div>
  );
}
