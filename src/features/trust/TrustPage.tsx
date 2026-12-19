import { useState } from 'react';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { platform } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { useSettings } from '@/state/settings.store';
import { useWorkspace } from '@/state/workspace.store';
import { addTrustedPath, K_PATHS, K_RESTRICTED, removeTrustedPath, trustKey, useTrust } from './trustCore';

const EMPTY: string[] = [];
const asList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : EMPTY);

/** Settings ▸ Security ▸ Workspace Trust: the managed list of trusted folders. */
export default function TrustPage() {
  const trusted = useSettings((s) => s.appValues[K_PATHS]);
  const restricted = useSettings((s) => s.appValues[K_RESTRICTED]);
  const state = useTrust((s) => s.reason);
  const matched = useTrust((s) => s.matched);
  const root = useWorkspace((s) => s.root);
  const [text, setText] = useState('');
  const paths = asList(trusted);
  const memory = asList(restricted);

  const add = (p: string): void => {
    const v = p.trim();
    if (!v) return;
    addTrustedPath(v);
    setText('');
  };
  const browse = async (title: string): Promise<void> => {
    const dir = await platform().dialog.pickFolder({ title });
    if (dir) add(dir);
  };

  const status = !root ? 'No folder is open.'
    : state === 'disabled' ? 'Workspace Trust is switched off: every folder is treated as trusted.'
    : state === 'demo' ? 'Demo workspace (browser preview) — trusted automatically.'
    : state === 'trusted-path' ? `The open folder is trusted through “${matched}”.`
    : 'The open folder is in Restricted Mode.';

  return (
    <div style={{ display: 'grid', gap: 10, maxWidth: 720 }}>
      <div className="st-note">{status}</div>
      <div className="st-title">Trusted folders</div>
      <div className="st-note">A folder is trusted when it is, or lies inside, one of these entries (longest match wins; case-insensitive on Windows). Removing an entry restricts the open folder immediately for anything started afterwards; programs that are already running keep running until you restart them.</div>
      <div className="st-list" style={{ maxHeight: 220 }}>
        <table className="st-table">
          <tbody>
            {paths.length === 0 && <tr><td className="st-note">No trusted folders.</td></tr>}
            {paths.map((p) => (
              <tr key={p}>
                <td style={{ fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>{p}</td>
                <td style={{ width: 1 }}><Button variant="ghost" aria-label={`Remove ${p}`} onClick={() => { removeTrustedPath(p); notify({ kind: 'info', title: 'Folder removed from the trusted list', timeoutMs: 2500 }); }}>Remove</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="st-inline">
        <Input value={text} placeholder="D:\Projects\MyApp" aria-label="Folder to trust" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(text); }} />
        <Button onClick={() => add(text)} disabled={!text.trim()}>Add</Button>
        <Button onClick={() => void browse('Trust folder')}>Browse…</Button>
        <Button onClick={() => void browse('Trust all projects in…')} data-tooltip="Trusts the chosen folder and everything inside it">Trust all in…</Button>
      </div>
      {root && !paths.some((p) => trustKey(p) === trustKey(root)) && state === 'restricted' && (
        <div><Button variant="primary" onClick={() => add(root)}>Trust the open folder</Button></div>
      )}
      {memory.length > 0 && (
        <>
          <div className="st-title">Folders you opened in Restricted Mode</div>
          <div className="st-note">Used when “Ask about trust” is set to “Only for folders I have not decided on”.</div>
          <div className="st-list" style={{ maxHeight: 120 }}>
            <table className="st-table"><tbody>{memory.map((p) => <tr key={p}><td style={{ fontFamily: 'var(--font-mono)' }}>{p}</td></tr>)}</tbody></table>
          </div>
          <div><Button variant="ghost" onClick={() => useSettings.getState().setValue(K_RESTRICTED, [], 'app')}>Forget these decisions</Button></div>
        </>
      )}
    </div>
  );
}
