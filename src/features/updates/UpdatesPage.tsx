import { useEffect, useState } from 'react';
import { APP_NAME } from '@/app/brand';
import { BUILD_INFO } from '@/app/buildInfo';
import { APP_VERSION } from '@/app/version';
import { platformReady } from '@/app/services';
import { Button } from '@/ui/Button';
import { useSetting } from '@/features/settings/api';
import { checkAndShow } from './UpdateDialog';

/** Settings ▸ Appearance & Behavior ▸ Updates: version / build info + manual check (the generated form follows). */
export default function UpdatesPage() {
  const channel = useSetting<string>('updates.channel');
  const url = useSetting<string>('updates.manifestUrl');
  const last = useSetting<number>('updates.lastCheck');
  const [where, setWhere] = useState('');
  useEffect(() => { void platformReady.then((p) => p.system.info()).then((i) => setWhere(i.portable ? `portable (${i.exeDir})` : i.os === 'web' ? 'browser preview' : `installed (${i.exeDir})`)); }, []);
  return (
    <div style={{ display: 'grid', gap: 6, maxWidth: 640, marginBottom: 12 }}>
      <div style={{ fontSize: 15, fontWeight: 600 }}>{APP_NAME} {APP_VERSION}</div>
      <div className="st-note">Built {BUILD_INFO.buildDate} · channel “{channel}” · {where || '…'}</div>
      <div className="st-note">{url.trim() ? `Update manifest: ${url}` : 'No update manifest URL is configured; automatic and manual checks are unavailable until you set one below.'}{last ? ` · last check ${new Date(last).toLocaleString()}` : ''}</div>
      <div><Button onClick={() => void checkAndShow()}>Check for Updates…</Button></div>
    </div>
  );
}
