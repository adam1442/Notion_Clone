import { useEffect, useRef, useState } from 'react';
import { Code2, Puzzle, Upload, Trash2, Download } from 'lucide-react';
import { getPlugins, registerPlugin } from '@/plugins/registry';
import { pluginRecords, setPluginEnabled, uninstallPlugin } from '@/plugins/runtime';
import { getMonaco, loadMonaco } from '@/features/editor/monaco/loader';
import { Button } from '@/ui/Button';
import { createPackagePlugin } from '@/plugins/packages/adapter';
import { exportKPlugin, getInstalledPackages, installKPlugin, uninstallKPlugin } from '@/plugins/packages/store';
import shaderReadme from '@/plugins/shaders/README.md?raw';

export function PluginsPage() {
  const [, refresh] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const records = pluginRecords();

  useEffect(() => {
    let mounted = true;
    void loadMonaco()
      .then(monaco => import('@/plugins/runtime').then(runtime => runtime.activatePlugins(monaco)))
      .then(() => { if (mounted) refresh(value => value + 1); })
      .catch(error => {
        console.error('[plugins] failed to initialize plugin page', error);
        if (mounted) refresh(value => value + 1);
      });
    return () => { mounted = false; };
  }, []);

  const toggle = async (id: string, enabled: boolean) => {
    setBusy(id);
    setNotice(null);
    try {
      await setPluginEnabled(id, enabled, getMonaco() ?? undefined);
      setNotice({ kind: 'success', text: enabled ? 'Plugin enabled.' : 'Plugin disabled.' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setNotice({ kind: 'error', text: message });
      console.error('[plugins] failed to change plugin state', id, error);
    } finally {
      setBusy(null);
      refresh(value => value + 1);
    }
  };

  const installFile = async (file?: File) => {
    if (!file) return;
    setBusy('install');
    setNotice(null);
    let installedId: string | null = null;
    try {
      if (file.size > 256 * 1024) throw new Error('Package is too large (maximum 256 KiB).');
      if (!file.name.toLowerCase().endsWith('.kplugin')) {
        throw new Error('Choose a .kplugin package file.');
      }
      const pkg = installKPlugin(await file.text());
      installedId = pkg.manifest.id;
      try {
        registerPlugin(createPackagePlugin(pkg));
      } catch (error) {
        uninstallKPlugin(pkg.manifest.id);
        installedId = null;
        throw error;
      }
      const monaco = await loadMonaco();
      await setPluginEnabled(pkg.manifest.id, true, monaco);
      setNotice({ kind: 'success', text: `${pkg.manifest.name} ${pkg.manifest.version} installed and enabled.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (installedId) {
        // Keep an installed package visibly disabled if Monaco could not initialize.
        try { await setPluginEnabled(installedId, false); } catch (disableError) {
          console.error('[plugins] failed to leave an uninitialized package disabled', disableError);
        }
      }
      setNotice({ kind: 'error', text: installedId ? `Package installed but could not be activated: ${message}` : message });
      console.error('[plugins] package installation failed', error);
    } finally {
      setBusy(null);
      if (fileInput.current) fileInput.current.value = '';
      refresh(value => value + 1);
    }
  };

  const exportPackage = (id: string) => {
    const pkg = getInstalledPackages().find(item => item.manifest.id === id);
    if (!pkg) {
      setNotice({ kind: 'error', text: 'The installed package could not be found in local storage.' });
      return;
    }
    const blob = new Blob([exportKPlugin(pkg)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${id}.kplugin`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice({ kind: 'success', text: `${pkg.manifest.name} package exported.` });
  };

  const remove = async (id: string, name: string) => {
    if (!window.confirm(`Uninstall "${name}"? Its language contributions will be removed.`)) return;
    setBusy(id);
    setNotice(null);
    try {
      await uninstallPlugin(id);
      setNotice({ kind: 'success', text: `${name} was uninstalled.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setNotice({ kind: 'error', text: message });
    } finally {
      setBusy(null);
      refresh(value => value + 1);
    }
  };

  return (
    <div>
      <div className="st-note">Manage editor extensions. Existing IDE features remain built-in and independent of plugins.</div>
      <section className="st-section">
        <div className="st-title"><Puzzle size={18} aria-hidden="true" /><b>Install plugin</b></div>
        <div className="st-desc">Install a declarative .kplugin package from your computer. Packages can add language definitions, file extensions, keywords, types, constants and snippets.</div>
        <div className="st-toolbar">
          <input
            ref={fileInput}
            type="file"
            accept=".kplugin,application/json"
            hidden
            onChange={event => void installFile(event.currentTarget.files?.[0])}
          />
          <Button disabled={busy !== null} loading={busy === 'install'} onClick={() => fileInput.current?.click()}>
            <Upload size={15} /> Install from file…
          </Button>
        </div>
        <div className="st-note">Only data-only .kplugin packages are accepted. Arbitrary JavaScript, remote scripts, filesystem access and process execution are not supported.</div>
      </section>

      {notice && <div className={notice.kind === 'error' ? 'st-error' : 'st-note'} role={notice.kind === 'error' ? 'alert' : 'status'} aria-live="polite">{notice.text}</div>}

      {records.map(record => {
        const Icon = record.manifest.icon === 'code-2' ? Code2 : Puzzle;
        const isExtension = record.manifest.kind === 'extension';
        const actionLabel = busy === record.manifest.id
          ? 'Working…'
          : record.state === 'enabled' ? 'Disable' : record.state === 'error' ? 'Retry' : 'Enable';
        const readme = record.manifest.id === 'com.kekenik.opengl-shader-tools'
          ? shaderReadme
          : isExtension ? record.manifest.readme : '';

        return (
          <section key={record.manifest.id} className="st-section">
            <div className="st-title">
              <Icon size={18} aria-hidden="true" />
              <b>{record.manifest.name}</b>
              <span className="st-badge">{record.manifest.version}</span>
              <span className="st-badge" aria-live="polite">{record.state}</span>
            </div>
            <div className="st-desc">{record.manifest.description}</div>
            <div className="st-note">Publisher: {record.manifest.publisher} · API: {record.manifest.apiVersion} · {record.manifest.kind}</div>
            <div className="st-note">Permissions: {record.manifest.permissions.join(', ') || 'None'}</div>
            {record.error && <div className="st-error" role="alert">{record.error}</div>}
            <div className="st-toolbar">
              <Button disabled={busy !== null} onClick={() => void toggle(record.manifest.id, record.state !== 'enabled')}>{actionLabel}</Button>
              {isExtension && (
                <>
                  <Button variant="secondary" disabled={busy !== null} onClick={() => exportPackage(record.manifest.id)}>
                    <Download size={14} /> Export
                  </Button>
                  <Button variant="danger" disabled={busy !== null} onClick={() => void remove(record.manifest.id, record.manifest.name)}>
                    <Trash2 size={14} /> Uninstall
                  </Button>
                </>
              )}
            </div>
            {readme && (
              <details className="st-note">
                <summary>View README</summary>
                <pre className="st-pre">{readme}</pre>
              </details>
            )}
          </section>
        );
      })}

      {getPlugins().length === 0 && <div className="st-note">No plugins registered.</div>}
      <div className="st-note">Installed packages are stored locally. V1 accepts declarative contributions only; executable third-party plugins, package signatures, marketplace, automatic updates and remote installation are not available yet. See docs/PLUGINS.md.</div>
    </div>
  );
}
