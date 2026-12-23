import { useSetting, setSetting } from '@/features/settings/api';
import { Button } from '@/ui/Button';
import { Switch } from '@/ui/Switch';
import { openPluginsFolder, reloadWindow } from './actions';
import { S } from './strings';

export function SettingsTab() {
  const allowCode = useSetting<boolean>('plugins.allowCodePlugins') === true;
  const safeMode = useSetting<boolean>('plugins.safeMode') === true;
  return (
    <div className="pm-settings">
      <p className="pm-sub">{S.settings.intro}</p>
      {safeMode && <div className="pm-note" data-tone="warn" role="status">{S.settings.safeModeBanner}</div>}
      <div className="pm-setting">
        <Switch block checked={allowCode} onChange={(v) => setSetting('plugins.allowCodePlugins', v)} label={S.settings.allowCode} />
        <div className="pm-sub">{S.settings.allowCodeHint}</div>
      </div>
      <div className="pm-setting">
        <Switch block checked={safeMode} onChange={(v) => setSetting('plugins.safeMode', v)} label={S.settings.safeMode} />
        <div className="pm-sub">{S.settings.safeModeHint}</div>
      </div>
      <div className="pm-actions">
        <Button onClick={() => void openPluginsFolder()}>{S.settings.openFolder}</Button>
        <Button onClick={reloadWindow}>{S.settings.reloadWindow}</Button>
      </div>
    </div>
  );
}
