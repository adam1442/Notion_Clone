import { useEffect, useMemo, useState } from 'react';
import { PERMISSIONS, type InspectedPackage, type Permission, type PluginRecord } from '@/plugins';
import { Checkbox } from '@/ui/Checkbox';
import { Dialog } from '@/ui/Dialog';
import { Markdown } from '@/ui/markdown';
import { confirmDialog, showDialog } from '@/features/project/dialogs';
import { imageMime } from './assets';
import { ErrorNotice, IconTile, Spinner } from './parts';
import { isSensitivePermission, permissionText } from './presentation';
import { S } from './strings';
import { useBlobImages } from './useBlobImages';

export interface ReviewDecision {
  consent: Permission[];
  /** The user ticked “turn on Allow code plugins”. */
  enableCodePlugins: boolean;
}

interface ReviewProps {
  pkg: InspectedPackage;
  existing?: PluginRecord;
  codePluginsAllowed: boolean;
  compare(a: string, b: string): number;
  /** Performs the installation; throws on failure (the dialog stays open and shows the error). */
  run(decision: ReviewDecision): Promise<void>;
  close(): void;
}

function PackageIcon({ pkg, size }: { pkg: InspectedPackage; size: number }) {
  const [broken, setBroken] = useState(false);
  const url = useMemo(() => {
    const bytes = pkg.files.get(pkg.manifest.icon);
    const mime = imageMime(pkg.manifest.icon);
    return bytes && mime ? URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime })) : null;
  }, [pkg]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);
  if (!url || broken) return <IconTile id={pkg.manifest.id} name={pkg.manifest.displayName} size={size} />;
  return <img className="pm-icon" src={url} width={size} height={size} alt="" onError={() => setBroken(true)} />;
}

function ReviewBody({ pkg, existing, codePluginsAllowed, compare, run, close }: ReviewProps) {
  const m = pkg.manifest;
  const isCode = m.kind === 'code';
  const [consented, setConsented] = useState(false);
  const [enableCode, setEnableCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const readme = useMemo(() => {
    const bytes = pkg.files.get(m.readme);
    return bytes ? new TextDecoder().decode(bytes) : null;
  }, [pkg, m.readme]);
  const resolveImage = useBlobImages(readme, async (path) => pkg.files.get(path) ?? null);

  let versionNote: string | null = null;
  if (existing) {
    const order = compare(m.version, existing.version);
    versionNote = order === 0 ? S.review.sameVersion(m.version) : order < 0 ? S.review.downgrade(existing.version, m.version) : S.review.replaces(existing.version, m.version);
  }

  const canInstall = !busy && (!isCode || (consented && (codePluginsAllowed || enableCode)));
  const permissions = m.permissions.length > 0 ? m.permissions : [];

  const confirm = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await run({ consent: isCode ? [...m.permissions] : [], enableCodePlugins: isCode && enableCode });
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      title={S.review.title}
      width={560}
      onClose={() => !busy && close()}
      buttons={[
        { id: 'cancel', label: S.actions.cancel, disabled: busy, onClick: close },
        { id: 'ok', label: busy ? S.review.progress : existing ? S.review.confirmUpdate : S.review.confirm, primary: true, disabled: !canInstall, onClick: () => void confirm() },
      ]}
    >
      <div className="pm-review">
        <div className="pm-review-head">
          <PackageIcon pkg={pkg} size={48} />
          <div className="pm-review-title">
            <div className="pm-name">{m.displayName}</div>
            <div className="pm-sub">
              {m.publisher} · {m.id} · v{m.version}
            </div>
            <div className="pm-badges">
              <span className="pm-badge" data-tone={isCode ? 'warn' : 'neutral'}>
                {S.kinds[m.kind]}
              </span>
              {m.preview && <span className="pm-badge" data-tone="info">{S.badges.preview}</span>}
            </div>
          </div>
        </div>
        <p className="pm-desc" dir="auto">{m.description}</p>
        {versionNote && <div className="pm-note" data-tone="info">{versionNote}</div>}
        <div className="pm-note" data-tone="warn">{S.review.unsigned}</div>

        <div className="pm-section-title">{S.review.permissions}</div>
        {permissions.length === 0 ? (
          <div className="pm-sub">{S.review.noPermissions}</div>
        ) : (
          <ul className="pm-perms">
            {permissions.filter((p) => (PERMISSIONS as readonly string[]).includes(p)).map((p) => (
              <li key={p} data-sensitive={isSensitivePermission(p) || undefined}>
                <code>{p}</code> {permissionText(p)}
              </li>
            ))}
          </ul>
        )}
        {isCode && (
          <div className="pm-consent">
            <div className="pm-note" data-tone="warn">{S.review.codeWarning}</div>
            <Checkbox checked={consented} onChange={setConsented} label={S.review.consent} />
            {!codePluginsAllowed && <Checkbox checked={enableCode} onChange={setEnableCode} label={S.review.allowCode} />}
          </div>
        )}
        {readme && (
          <>
            <div className="pm-section-title">{S.review.readme}</div>
            <div className="pm-readme-preview">
              <Markdown source={readme} resolveImage={resolveImage} />
            </div>
          </>
        )}
        {busy && (
          <div className="pm-progress" role="status">
            <Spinner /> {S.review.progress}
          </div>
        )}
        {error && <ErrorNotice message={error} packageInfo={{ id: m.id, version: m.version }} />}
      </div>
    </Dialog>
  );
}

/** Resolves when the dialog closes (after a successful install or a cancel). */
export function showInstallReview(props: Omit<ReviewProps, 'close'>): Promise<void> {
  return showDialog<void>((close) => <ReviewBody {...props} close={() => close()} />).then(() => undefined);
}

/* ------------------------------------------------------------------------------------------ uninstall */

function UninstallBody({ record, dependents, close }: { record: PluginRecord; dependents: string[]; close(v?: { deleteData: boolean } | null): void }) {
  const [deleteData, setDeleteData] = useState(false);
  return (
    <Dialog
      open
      title={S.uninstall.title}
      onClose={() => close(null)}
      buttons={[
        { id: 'cancel', label: S.actions.cancel, onClick: () => close(null) },
        { id: 'ok', label: S.uninstall.confirm, primary: true, onClick: () => close({ deleteData }) },
      ]}
    >
      <p className="pm-desc">{S.uninstall.message(record.manifest.displayName)}</p>
      {dependents.length > 0 && <div className="pm-note" data-tone="warn">{S.uninstall.dependents(dependents.join(', '))}</div>}
      <Checkbox checked={deleteData} onChange={setDeleteData} label={S.uninstall.deleteData} />
    </Dialog>
  );
}

/** `null` when cancelled. */
export async function confirmUninstall(record: PluginRecord, dependents: string[]): Promise<{ deleteData: boolean } | null> {
  const result = await showDialog<{ deleteData: boolean } | null>((close) => <UninstallBody record={record} dependents={dependents} close={close} />);
  return result ?? null;
}

export function confirmDisableWithDependents(record: PluginRecord, dependents: string[]): Promise<boolean> {
  return confirmDialog({ title: S.disableDependents.title, message: S.disableDependents.message(record.manifest.displayName, dependents.join(', ')), confirmLabel: S.disableDependents.confirm });
}

export function confirmExternalLink(url: string): Promise<boolean> {
  return confirmDialog({
    title: S.externalLink.title,
    message: (
      <>
        <p>{S.externalLink.message}</p>
        <p>
          <code className="pm-url">{url}</code>
        </p>
      </>
    ),
    confirmLabel: S.externalLink.confirm,
  });
}
