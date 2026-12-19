import type { ReactNode } from 'react';
import { platform } from '@/app/services';
import { dirname, relative } from '@/platform/path';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import type { ProjectModel } from '@/features/project/types';
import { CONFIGS, PRESETS, RIDS, defaultPublishDir, isDesktopUi, presetById, type PublishProfile } from './model';
import type { Hint } from './validate';

const Field = ({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) => (
  <div className="pw-field"><label>{label}</label><div>{children}{hint && <small>{hint}</small>}</div></div>
);

interface Props { draft: PublishProfile; project?: ProjectModel; projectPath: string; hints: Hint[]; onChange(p: PublishProfile): void; presetId: string; onPreset(id: string): void }

/** Right-hand side of the wizard: every option of the profile, plain-language preset notes and the validation hints. */
export function WizardForm({ draft: d, project, projectPath, hints, onChange, presetId, onPreset }: Props) {
  const set = (patch: Partial<PublishProfile>): void => onChange({ ...d, ...patch });
  const desktop = isDesktopUi(project);
  const preset = presetById(presetId);
  const ridKnown = d.runtimeIdentifier === '' || (RIDS as readonly string[]).includes(d.runtimeIdentifier);
  const tfms = project?.targetFrameworks ?? [];
  const setRid = (rid: string): void => set({ runtimeIdentifier: rid, publishDir: defaultPublishDir({ ...d, runtimeIdentifier: rid }, project) });
  const browse = async (): Promise<void> => {
    const f = await platform().dialog.pickFolder({ title: 'Publish output folder' });
    if (!f) return;
    const rel = relative(dirname(projectPath), f);
    set({ publishDir: (rel.startsWith('..') && /^[A-Za-z]:/.test(f) ? f : rel).replace(/\//g, '\\') + '\\' });
  };

  return (
    <div className="pw-form">
      <Field label="Preset">
        <Select value={presetId} options={[{ value: '', label: '(custom)' }, ...PRESETS.map((p) => ({ value: p.id, label: p.title }))]} onChange={onPreset} aria-label="Preset" />
        {preset ? (
          <div className="pw-preset"><p>{preset.summary}</p><p><b>Size:</b> {preset.size}</p><ul>{preset.caveats.map((c) => <li key={c}>{c}</li>)}</ul></div>
        ) : <small>Pick a preset to fill the options below; everything stays editable.</small>}
      </Field>

      <h4>Target</h4>
      <Field label="Configuration">
        <Select value={(CONFIGS as readonly string[]).includes(d.configuration) ? d.configuration : ''} options={[...CONFIGS.map((c) => ({ value: c, label: c })), { value: '', label: 'Custom…' }]} onChange={(v) => set({ configuration: v || d.configuration })} aria-label="Configuration" />
        {!(CONFIGS as readonly string[]).includes(d.configuration) && <Input value={d.configuration} onChange={(e) => set({ configuration: e.target.value })} aria-label="Custom configuration" />}
      </Field>
      <Field label="Target framework" hint={tfms.length > 1 ? 'Multi-targeted project: a framework must be chosen.' : undefined}>
        <Select value={d.targetFramework} options={[...(tfms.length > 1 ? [] : [{ value: '', label: `(project default${tfms[0] ? `: ${tfms[0]}` : ''})` }]), ...tfms.map((t) => ({ value: t, label: t }))]} onChange={(v) => set({ targetFramework: v, publishDir: defaultPublishDir({ ...d, targetFramework: v }, project) })} aria-label="Target framework" />
      </Field>
      <Field label="Runtime identifier">
        <Select value={ridKnown ? d.runtimeIdentifier : '__custom'} options={[{ value: '', label: '(portable — no RID)' }, ...RIDS.map((r) => ({ value: r, label: r })), { value: '__custom', label: 'Custom (advanced)…' }]} onChange={(v) => setRid(v === '__custom' ? 'win7-x64' : v)} aria-label="Runtime identifier" />
        {!ridKnown && <Input value={d.runtimeIdentifier} onChange={(e) => set({ runtimeIdentifier: e.target.value.trim() })} placeholder="e.g. win10-x64" aria-label="Custom runtime identifier" />}
      </Field>

      <h4>Deployment</h4>
      <div className="pw-checks">
        <Checkbox checked={d.selfContained} onChange={(v) => set({ selfContained: v, ...(v ? {} : { compressSingleFile: false, trimmed: false }) })} label="Self-contained (bundle the .NET runtime)" />
        <Checkbox checked={d.singleFile} onChange={(v) => set({ singleFile: v })} label="Single file (PublishSingleFile)" />
        <div className="pw-sub">
          <Checkbox checked={d.nativeLibsExtract} disabled={!d.singleFile} onChange={(v) => set({ nativeLibsExtract: v })} label="Include native libraries in the exe (extract on first run)" />
          <Checkbox checked={d.compressSingleFile} disabled={!d.singleFile || !d.selfContained} onChange={(v) => set({ compressSingleFile: v })} label="Compress the bundle (self-contained only)" />
        </div>
        <Checkbox checked={d.readyToRun} onChange={(v) => set({ readyToRun: v })} label="ReadyToRun (faster start, bigger files; needs a RID)" />
        <Checkbox checked={d.trimmed && !desktop} disabled={desktop || !d.selfContained} onChange={(v) => set({ trimmed: v })} label="Trim unused code (PublishTrimmed)" />
        {desktop && <div className="pw-warn">⚠ Trimming is disabled: it is not supported for WPF and WinForms apps (the SDK raises NETSDK1168 / NETSDK1175 and the app can fail at runtime). Use satellite-language filtering and compression instead.</div>}
        {d.trimmed && !desktop && <div className="pw-sub"><Select value={d.trimMode} options={[{ value: '', label: 'Trim mode: SDK default' }, { value: 'partial', label: 'partial (framework only)' }, { value: 'full', label: 'full (all assemblies)' }]} onChange={(v) => set({ trimMode: v as PublishProfile['trimMode'] })} aria-label="Trim mode" /></div>}
        <Checkbox checked={d.invariantGlobalization} onChange={(v) => set({ invariantGlobalization: v })} label="Invariant globalization (drops ICU/culture data)" />
        <Checkbox checked={d.stripPdb} onChange={(v) => set({ stripPdb: v })} label="Strip debug symbols (no .pdb files)" />
      </div>
      <Field label="Satellite languages" hint="Semicolon list, e.g. en;fa. Empty keeps every language folder from every package.">
        <Input value={d.satelliteLanguages} onChange={(e) => set({ satelliteLanguages: e.target.value })} placeholder="en;fa" aria-label="Satellite resource languages" />
        <div className="pw-quick"><Button onClick={() => set({ satelliteLanguages: 'en;fa' })}>en;fa</Button><Button onClick={() => set({ satelliteLanguages: 'en' })}>en</Button><Button onClick={() => set({ satelliteLanguages: '' })}>keep all</Button></div>
      </Field>

      <h4>Output</h4>
      <Field label="Output folder" hint="Relative to the project folder (stored as PublishDir).">
        <div className="pw-row"><Input value={d.publishDir} onChange={(e) => set({ publishDir: e.target.value })} aria-label="Output folder" /><Button onClick={() => void browse()}>Browse…</Button></div>
      </Field>
      <div className="pw-checks">
        <Checkbox checked={d.cleanOutput} onChange={(v) => set({ cleanOutput: v })} label="Clean the output folder before publishing" />
        <Checkbox checked={d.zipAfter} onChange={(v) => set({ zipAfter: v })} label="Create a .zip next to the output folder afterwards" />
      </div>
      <Field label="Version stamp" hint="Optional, passed as -p:Version=… (e.g. 1.4.0).">
        <Input value={d.version} onChange={(e) => set({ version: e.target.value })} placeholder="1.0.0" aria-label="Version" />
      </Field>
      <Field label="Extra files" hint="One path per line, relative to the project folder; copied into the output after publishing.">
        <textarea className="pw-textarea" rows={3} value={d.extraFiles} onChange={(e) => set({ extraFiles: e.target.value })} aria-label="Extra files" spellCheck={false} />
      </Field>

      <div className="pw-hints">
        {hints.map((h, i) => <div key={i} className={`pw-hint ${h.level}`}>{h.level === 'error' ? '✖' : h.level === 'warning' ? '⚠' : 'ℹ'} {h.text}</div>)}
      </div>
    </div>
  );
}
