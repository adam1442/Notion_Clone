import { useCallback, useEffect, useMemo, useState } from 'react';
import { promptDialog } from '@/features/explorer/dialogsUi';
import { projectService } from '@/features/project/projectService';
import { showDialog } from '@/features/project/dialogs';
import { listGroups } from '@/features/resx/resxGroup';
import { confirmBox } from '@/features/resx/resxDialogs';
import { getSetting } from '@/features/settings/api';
import { dirname } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { PRESETS, isDesktopUi, newProfile, presetById, type PublishProfile } from './model';
import { deleteProfile, duplicateProfile, listProfiles, loadProfile, renameProfile, saveProfile } from './profiles';
import { runPublish } from './runner';
import { hasErrors, validateProfile } from './validate';
import { WizardForm } from './WizardForm';
import './publish.css';

const NEW_ID = '::new';

function Wizard({ projectPath, close }: { projectPath: string; close(): void }) {
  const project = projectService.getLoaded(projectPath);
  const [names, setNames] = useState<string[]>([]);
  const [sel, setSel] = useState<string>(NEW_ID);
  const [draft, setDraft] = useState<PublishProfile>(() => PRESETS[1].apply(newProfile('Release-win-x64', project)));
  const [dirty, setDirty] = useState(true);
  const [presetId, setPresetId] = useState('sc-folder');
  const [cultures, setCultures] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async (select?: string): Promise<void> => {
    const l = await listProfiles(projectPath);
    setNames(l);
    const target = select ?? (l[0] ?? NEW_ID);
    if (target !== NEW_ID && l.includes(target)) {
      try { setDraft(await loadProfile(projectPath, target)); setSel(target); setDirty(false); setPresetId(''); } catch (e) { notify({ kind: 'error', title: 'Publish profile', message: e instanceof Error ? e.message : String(e) }); }
    }
  }, [projectPath]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const ac = new AbortController();
    void listGroups(dirname(projectPath), ac.signal).then((gs) => setCultures([...new Set(gs.flatMap((g) => g.cultures.map((c) => c.culture)))]), () => undefined);
    return () => ac.abort();
  }, [projectPath]);

  const hints = useMemo(() => validateProfile(draft, project, { autoRestore: getSetting<boolean>('publish.autoRestore'), projectCultures: cultures }), [draft, project, cultures]);
  const blocked = hasErrors(hints);
  const edit = (p: PublishProfile): void => { setDraft(p); setDirty(true); setPresetId(''); };

  const newOne = async (): Promise<void> => {
    const name = await promptDialog({ title: 'New publish profile', label: 'Profile name', initial: uniqueName('Profile', names), ok: 'Create' });
    if (!name) return;
    setSel(NEW_ID);
    setDraft(PRESETS[1].apply(newProfile(name.trim(), project)));
    setPresetId('sc-folder');
    setDirty(true);
  };
  const save = async (): Promise<boolean> => {
    setBusy(true);
    try {
      const err = await saveProfile(projectPath, draft);
      if (err) { notify({ kind: 'error', title: 'Could not save the profile', message: err }); return false; }
      setSel(draft.name);
      setDirty(false);
      setNames(await listProfiles(projectPath));
      return true;
    } finally { setBusy(false); }
  };
  const run = async (saved: boolean): Promise<void> => {
    if (saved && !(await save())) return;
    close();
    void runPublish({ projectPath, profile: draft, saved });
  };
  const dup = async (): Promise<void> => {
    const to = await promptDialog({ title: 'Duplicate profile', label: 'New name', initial: uniqueName(`${draft.name}-copy`, names), ok: 'Duplicate' });
    if (!to || sel === NEW_ID) return;
    const err = await duplicateProfile(projectPath, sel, to.trim());
    if (err) notify({ kind: 'error', title: 'Duplicate profile', message: err });
    else await refresh(to.trim());
  };
  const ren = async (): Promise<void> => {
    const to = await promptDialog({ title: 'Rename profile', label: 'New name', initial: sel, ok: 'Rename' });
    if (!to || sel === NEW_ID || to === sel) return;
    const err = await renameProfile(projectPath, sel, to.trim());
    if (err) notify({ kind: 'error', title: 'Rename profile', message: err });
    else await refresh(to.trim());
  };
  const del = async (): Promise<void> => {
    if (sel === NEW_ID || !(await confirmBox('Delete publish profile', `Delete ${sel}.pubxml? (Local History keeps a copy.)`, 'Delete'))) return;
    await deleteProfile(projectPath, sel);
    await refresh();
    if (!(await listProfiles(projectPath)).length) { setSel(NEW_ID); setDirty(true); }
  };
  const onPreset = (id: string): void => {
    const pr = presetById(id);
    if (!pr) return setPresetId('');
    const next = pr.apply(draft);
    setDraft(isDesktopUi(project) ? { ...next, trimmed: false } : next);
    setDirty(true);
    setPresetId(id);
  };

  return (
    <Dialog open title={`Publish — ${project?.name ?? projectPath}`} width={940} onClose={close} buttons={[
      { id: 'close', label: 'Close', onClick: close },
      { id: 'save', label: 'Save profile', disabled: busy || !dirty || !draft.name.trim(), onClick: () => void save() },
      { id: 'once', label: 'Publish without saving', disabled: blocked, onClick: () => void run(false) },
      { id: 'go', label: 'Save & Publish', primary: true, disabled: blocked || busy || !draft.name.trim(), onClick: () => void run(true) },
    ]}>
      <div className="pw-root">
        <div className="pw-side">
          <div className="pw-side-title">Profiles</div>
          <div className="pw-list">
            {names.map((n) => <button key={n} className={`pw-item${n === sel ? ' sel' : ''}`} onClick={() => void refresh(n)}>{n}</button>)}
            {sel === NEW_ID && <div className="pw-item sel">{draft.name} <em>(new)</em></div>}
            {!names.length && sel !== NEW_ID && <div className="pw-empty">No profiles yet</div>}
          </div>
          <div className="pw-side-btns">
            <Button onClick={() => void newOne()}>New…</Button>
            <Button onClick={() => void dup()} disabled={sel === NEW_ID}>Duplicate…</Button>
            <Button onClick={() => void ren()} disabled={sel === NEW_ID}>Rename…</Button>
            <Button onClick={() => void del()} disabled={sel === NEW_ID}>Delete…</Button>
          </div>
          <small>Stored in <code>Properties/PublishProfiles/*.pubxml</code> — usable with <code>dotnet publish -p:PublishProfile=&lt;name&gt;</code> and Visual Studio.</small>
        </div>
        <WizardForm draft={draft} project={project} projectPath={projectPath} hints={hints} onChange={edit} presetId={presetId} onPreset={onPreset} />
      </div>
    </Dialog>
  );
}

function uniqueName(base: string, taken: readonly string[]): string {
  if (!taken.includes(base)) return base;
  for (let i = 2; ; i++) if (!taken.includes(`${base}${i}`)) return `${base}${i}`;
}

export function openPublishWizard(projectPath: string): Promise<void | undefined> {
  return showDialog<void>((close) => <Wizard projectPath={projectPath} close={() => close()} />);
}
