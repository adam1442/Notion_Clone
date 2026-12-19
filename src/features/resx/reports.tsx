import { useEffect, useState, type ReactNode } from 'react';
import { platform } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { showDialog } from '@/features/project/dialogs';
import { useWorkspace } from '@/state/workspace.store';
import { notify } from '@/state/notifications.store';
import { Dialog } from '@/ui/Dialog';
import { basename } from '@/platform/path';
import { useResxNav, useResxView } from './customEditor';
import { designerClassName, propertyNames } from './designer';
import { parseResx } from './resxDoc';
import { listGroups, readBytesText, type GroupInfo } from './resxGroup';
import { sanitizeResourceKey } from './keys';

interface MissingRow { group: GroupInfo; culture: string; path: string; missing: string[]; total: number }

async function scanMissing(root: string, signal: AbortSignal, groupOnly?: string): Promise<MissingRow[]> {
  const groups = (await listGroups(root, signal)).filter((g) => !groupOnly || g.neutral === groupOnly);
  const out: MissingRow[] = [];
  for (const g of groups) {
    if (signal.aborted) break;
    const neutral = parseResx(await readBytesText(g.neutral).catch(() => ''));
    const base = neutral.entries.filter((e) => e.isString && e.value !== '');
    for (const c of g.cultures) {
      const d = parseResx(await readBytesText(c.path).catch(() => ''));
      const have = new Map(d.entries.filter((e) => e.isString).map((e) => [e.name, e.value]));
      out.push({ group: g, culture: c.culture, path: c.path, missing: base.filter((e) => (have.get(e.name) ?? '') === '').map((e) => e.name), total: base.length });
    }
  }
  return out;
}

function jump(neutral: string, name?: string, culture?: string): void {
  useResxView.getState().setXml(neutral, false);
  void EditorService.openFile(neutral).then(() => useResxNav.getState().go({ path: neutral, name, culture, onlyMissing: !name }));
}

function Report({ title, run, close }: { title: string; run(signal: AbortSignal): Promise<ReactNode>; close(): void }) {
  const [body, setBody] = useState<ReactNode>(null);
  useEffect(() => {
    const ac = new AbortController();
    run(ac.signal).then(setBody, (e) => setBody(<p>{e instanceof Error ? e.message : String(e)}</p>));
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Dialog open title={title} width={760} onClose={close} buttons={[{ id: 'ok', label: 'Close', primary: true, onClick: close }]}>
      <div className="rx-report" style={{ maxHeight: 460, overflow: 'auto' }}>{body ?? <p>Scanning the solution…</p>}</div>
    </Dialog>
  );
}

const root = (): string | null => useWorkspace.getState().root ?? null;
const noRoot = (): void => void notify({ kind: 'info', title: 'Resources', message: 'Open a solution or folder first.' });

export async function showMissingReport(): Promise<void> {
  const r = root();
  if (!r) return noRoot();
  await showDialog<void>((close) => (
    <Report title="Missing translations" close={() => close()} run={async (signal) => {
      const rows = await scanMissing(r, signal);
      if (!rows.length) return <p>No culture files (Name.fa.resx …) were found in the solution.</p>;
      const bad = rows.filter((x) => x.missing.length);
      return (
        <>
          <p>{bad.length ? `${bad.length} culture file(s) have missing translations.` : 'Every culture file is complete.'} “Missing” = the neutral value is non-empty and the culture value is absent or empty.</p>
          <table>
            <thead><tr><th>Resource</th><th>Culture</th><th>Missing</th><th>Total</th><th /></tr></thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.path}>
                  <td>{basename(x.group.neutral)}</td><td>{x.culture}</td><td style={{ color: x.missing.length ? 'var(--warn, #e0b24a)' : undefined }}>{x.missing.length}</td><td>{x.total}</td>
                  <td>{x.missing.length > 0 && <button className="rx-link" onClick={() => { close(); jump(x.group.neutral, x.missing[0], x.culture); }}>jump to first</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {bad.slice(0, 12).map((x) => (
            <div key={`k${x.path}`}>
              <h4>{basename(x.path)}</h4>
              {x.missing.slice(0, 25).map((k) => <div key={k}><button className="rx-link" dir="auto" onClick={() => { close(); jump(x.group.neutral, k, x.culture); }}>{k}</button></div>)}
              {x.missing.length > 25 && <div>… and {x.missing.length - 25} more (use “Only missing” in the grid)</div>}
            </div>
          ))}
        </>
      );
    }} />
  ));
}

const SRC = /\.(cs|xaml|cshtml|razor|vb)$/i;
const SKIP = /(\.Designer\.cs|\.g\.cs|\.g\.i\.cs)$/i;

/** Names used as `Class.Key` (code, XAML x:Static, nameof) or GetString("Key"). Memory stays small: only pairs of known classes are kept. */
async function collectUsage(rootDir: string, classes: ReadonlySet<string>, signal: AbortSignal): Promise<{ pairs: Set<string>; literals: Set<string>; files: number }> {
  const pairs = new Set<string>();
  const literals = new Set<string>();
  let files = 0;
  const it = platform().search.listFiles(rootDir, { exclude: ['**/bin/**', '**/obj/**', '**/node_modules/**', '**/.git/**'], respectGitignore: true }, signal);
  const re = /([\p{L}_][\p{L}\p{Nd}_]*)\.([\p{L}_][\p{L}\p{Nd}_]*)/gu;
  const gs = /GetString\(\s*"((?:[^"\\]|\\.)*)"/g;
  for await (const batch of it) {
    for (const p of batch) {
      if (!SRC.test(p) || SKIP.test(p) || files >= 8000) continue;
      try {
        const bytes = await platform().fs.readBytes(p);
        if (bytes.length > 2_000_000) continue;
        const t = new TextDecoder().decode(bytes);
        files++;
        for (let m = re.exec(t); m; m = re.exec(t)) if (classes.has(m[1])) pairs.add(`${m[1]}.${m[2]}`);
        for (let m = gs.exec(t); m; m = gs.exec(t)) literals.add(m[1]);
      } catch { /* unreadable file */ }
    }
    if (signal.aborted) break;
  }
  return { pairs, literals, files };
}

export async function showUnusedReport(only?: string): Promise<void> {
  const r = root();
  if (!r) return noRoot();
  await showDialog<void>((close) => (
    <Report title="Unused resources (best-effort)" close={() => close()} run={async (signal) => {
      const groups = (await listGroups(r, signal)).filter((g) => !only || g.neutral === only);
      const classes = new Set(groups.map((g) => designerClassName(g.name)));
      const use = await collectUsage(r, classes, signal);
      const rows: { g: GroupInfo; unused: string[]; total: number }[] = [];
      for (const g of groups) {
        const cls = designerClassName(g.name);
        const d = parseResx(await readBytesText(g.neutral).catch(() => ''));
        const strs = d.entries.filter((e) => e.isString);
        const names = propertyNames(strs.map((e) => e.name), cls);
        const unused = strs.filter((e) => !use.pairs.has(`${cls}.${names.get(e.name) ?? sanitizeResourceKey(e.name)}`) && !use.literals.has(e.name)).map((e) => e.name);
        rows.push({ g, unused, total: strs.length });
      }
      return (
        <>
          <p>Best-effort text search over {use.files} source file(s) for <code>Class.Key</code>, <code>x:Static res:Class.Key</code> and <code>GetString("Key")</code>. Keys built dynamically, used through reflection or from other repositories are reported as unused — review before deleting.</p>
          {rows.map(({ g, unused, total }) => (
            <div key={g.neutral}>
              <h4>{basename(g.neutral)} — {unused.length} of {total} unused</h4>
              {unused.slice(0, 60).map((k) => <div key={k}><button className="rx-link" dir="auto" onClick={() => { close(); jump(g.neutral, k); }}>{k}</button></div>)}
              {unused.length > 60 && <div>… and {unused.length - 60} more</div>}
            </div>
          ))}
          {!rows.length && <p>No .resx files found.</p>}
        </>
      );
    }} />
  ));
}
