// Installed and detected tools. Used by the tool window tab and by the settings page.
import { useEffect, useState } from 'react';
import { platform } from '@/app/services';
import { useTrust } from '@/features/trust/trustCore';
import { Button } from '@/ui/Button';
import { PACKAGES } from '../../toolchain/provision';
import { TOOL_IDS } from '../../toolchain/types';
import { detectTools } from './env';
import { cancelInstall, installTools, uninstallTools } from './service';
import { useTools } from './store';

const SOURCES = { setting: 'settings', provisioned: 'installed by Kekenik', 'vulkan-sdk': 'Vulkan SDK', path: 'PATH' } as const;

export function Provisioning() {
  const statuses = useTools((s) => s.statuses);
  const detecting = useTools((s) => s.detecting);
  const installed = useTools((s) => s.installed);
  const progress = useTools((s) => s.progress);
  const error = useTools((s) => s.installError);
  const trusted = useTrust((s) => s.trusted);
  const [windows, setWindows] = useState(false);

  useEffect(() => {
    void platform().system.info().then((i) => setWindows(i.os === 'windows'));
    void detectTools();
  }, [trusted]);

  return (
    <div className="glsl-provisioning">
      <div className="glsl-row">
        <Button size="sm" loading={detecting} onClick={() => void detectTools()}>
          Re-detect
        </Button>
        {windows && installed.length < PACKAGES.length && !progress && (
          <Button size="sm" variant="primary" disabled={!trusted} onClick={() => void installTools()}>
            Install Khronos shader tools
          </Button>
        )}
        {progress && (
          <>
            <span role="status">
              {progress.package}: {progress.phase}
              {progress.phase === 'download' && progress.total > 0 ? ` ${Math.min(100, Math.round((progress.received / progress.total) * 100))}%` : ''}
            </span>
            <progress max={progress.total || 1} value={progress.received} aria-label="Download progress" />
            <Button size="sm" onClick={cancelInstall}>
              Cancel
            </Button>
          </>
        )}
      </div>
      {!trusted && <p className="glsl-note">Restricted Mode: external tools are not run. Trust the workspace to use them.</p>}
      {error && (
        <p className="glsl-error" role="alert">
          {error}
        </p>
      )}
      <table className="glsl-table">
        <thead>
          <tr>
            <th>Tool</th>
            <th>Version</th>
            <th>Found in</th>
            <th>Path / problem</th>
          </tr>
        </thead>
        <tbody>
          {TOOL_IDS.map((id) => {
            const status = statuses.find((s) => s.id === id);
            return (
              <tr key={id}>
                <td>{id}</td>
                <td>{status?.info ? (status.info.version ?? 'unknown') : '—'}</td>
                <td>{status?.info ? SOURCES[status.info.source] : 'not found'}</td>
                <td className={status?.problem ? 'glsl-error' : 'glsl-path'}>{status?.problem ?? status?.info?.path ?? ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {PACKAGES.filter((p) => installed.includes(p.id)).map((p) => (
        <div className="glsl-row" key={p.id}>
          <span>
            {p.title} {p.version} — {p.license}
          </span>
          <Button size="sm" onClick={() => void uninstallTools(p.id)}>
            Remove
          </Button>
        </div>
      ))}
    </div>
  );
}

export default Provisioning;
