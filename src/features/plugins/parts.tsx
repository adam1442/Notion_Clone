import { memo, useEffect, useState } from 'react';
import { loadPluginIcon } from './assets';
import { buildDiagnostics, splitIssue } from './diagnostics';
import { badgesFor, initials, tileColor, type Badge } from './presentation';
import { S } from './strings';
import type { PluginRecord } from '@/plugins';
import { APP_VERSION } from '@/app/version';
import { Button } from '@/ui/Button';
import { writeClipboard } from '@/ui/clipboard';
import { notify } from '@/state/notifications.store';

export function Spinner({ size = 14 }: { size?: number }) {
  return <span className="pm-spin" role="progressbar" aria-label="Working" style={{ width: size, height: size }} />;
}

/** Deterministic coloured tile with initials: shown when an icon is missing, broken or still loading. */
export const IconTile = memo(function IconTile({ id, name, size }: { id: string; name: string; size: number }) {
  const tile = tileColor(id);
  return (
    <span className="pm-tile" aria-hidden style={{ width: size, height: size, background: tile.background, color: tile.color, fontSize: Math.round(size * 0.4) }}>
      {initials(name)}
    </span>
  );
});

interface PluginIconProps {
  id: string;
  version: string;
  name: string;
  iconPath: string;
  size: number;
  /** Already available (review dialog / marketplace). Skips the host lookup. */
  url?: string | null;
}

export const PluginIcon = memo(function PluginIcon({ id, version, name, iconPath, size, url }: PluginIconProps) {
  const [loaded, setLoaded] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
    if (url !== undefined) {
      setLoaded(url);
      return;
    }
    let live = true;
    setLoaded(null);
    void loadPluginIcon(id, version, iconPath).then((u) => live && setLoaded(u));
    return () => {
      live = false;
    };
  }, [id, version, iconPath, url]);
  if (!loaded || broken) return <IconTile id={id} name={name} size={size} />;
  return <img className="pm-icon" src={loaded} width={size} height={size} alt="" draggable={false} onError={() => setBroken(true)} />;
});

export const BadgeChip = memo(function BadgeChip({ badge }: { badge: Badge }) {
  return (
    <span className="pm-badge" data-tone={badge.tone}>
      {badge.label}
    </span>
  );
});

export function Badges({ record, hasUpdate }: { record: PluginRecord; hasUpdate: boolean }) {
  return (
    <>
      {badgesFor(record, hasUpdate).map((b) => (
        <BadgeChip key={b.id} badge={b} />
      ))}
    </>
  );
}

export async function copyText(text: string, what: string): Promise<void> {
  const ok = await writeClipboard(text);
  notify({ kind: ok ? 'info' : 'warning', title: ok ? `${what} copied` : `Could not copy ${what.toLowerCase()}`, timeoutMs: 2500 });
}

/** Actionable error: reason, which file/field, and a button that copies a path-masked report. */
export function ErrorNotice({ message, record, packageInfo }: { message: string; record?: PluginRecord; packageInfo?: { id?: string; version?: string } }) {
  const { where, text } = splitIssue(message);
  const diagnostics = buildDiagnostics({ record, packageInfo, appVersion: APP_VERSION, error: text, where });
  return (
    <div className="pm-error" role="alert">
      <div className="pm-error-title">{S.errors.title}</div>
      {where && (
        <div className="pm-error-line">
          <span className="pm-k">{S.errors.where}</span> <code>{where}</code>
        </div>
      )}
      <div className="pm-error-line">
        <span className="pm-k">{S.errors.reason}</span> {text}
      </div>
      <Button size="sm" onClick={() => void copyText(diagnostics, 'Diagnostics')}>
        {S.actions.copyDiagnostics}
      </Button>
    </div>
  );
}
