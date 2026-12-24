import { memo, type ReactNode } from 'react';
import type { PluginRecord } from '@/plugins';
import { Switch } from '@/ui/Switch';
import { UiIcon } from '@/ui/icons/UiIcon';
import { Badges, PluginIcon, Spinner } from './parts';
import { isLocked } from './presentation';
import { S } from './strings';

export interface PluginRowProps {
  record: PluginRecord;
  verified: boolean;
  hasUpdate: boolean;
  /** Optimistic enabled state while a toggle is in flight. */
  pendingEnabled?: boolean;
  working: boolean;
  onToggle(record: PluginRecord, enable: boolean): void;
}

/** One 56 px row of the installed list. Memoised: only rows whose own data changed re-render. */
export const PluginRow = memo(function PluginRow({ record, verified, hasUpdate, pendingEnabled, working, onToggle }: PluginRowProps) {
  const m = record.manifest;
  const locked = isLocked(record);
  const enabled = pendingEnabled ?? record.enabled;
  const busy = pendingEnabled !== undefined || working;
  return (
    <div className="pm-row" data-disabled={!enabled || undefined}>
      <PluginIcon id={record.id} version={record.version} name={m.displayName} iconPath={m.icon} size={40} />
      <div className="pm-row-text">
        <div className="pm-row-line1">
          <span className="pm-name" dir="auto">{m.displayName}</span>
          <span className="pm-version">{record.version}</span>
          <Badges record={record} hasUpdate={hasUpdate} />
        </div>
        <div className="pm-row-line2" dir="auto">
          <Publisher name={m.publisher} verified={verified} />
          {m.description}
        </div>
      </div>
      <div className="pm-row-end" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
        {busy && <Spinner />}
        {locked ? (
          <span className="pm-lock" data-tooltip={S.lockedBuiltin} role="img" aria-label={S.lockedBuiltin}>
            <UiIcon name="lock" size={14} />
          </span>
        ) : (
          <Switch checked={enabled} disabled={busy} onChange={(next) => onToggle(record, next)} aria-label={`${enabled ? S.actions.disable : S.actions.enable} ${m.displayName}`} />
        )}
      </div>
    </div>
  );
});

export function Publisher({ name, verified }: { name: string; verified: boolean }): ReactNode {
  return (
    <span className="pm-publisher">
      {name}
      {verified && (
        <span className="pm-verified" role="img" aria-label={S.verifiedTitle} data-tooltip={S.verifiedTitle}>
          ✓
        </span>
      )}
      <span aria-hidden> · </span>
    </span>
  );
}
