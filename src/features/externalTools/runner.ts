import { checkTrust } from '@/features/trust/trustCore';
import { platform } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { dirname, normalizeKey } from '@/platform/path';
import { EditorService } from '@/features/editor/service/EditorService';
import { allOpenPaths } from '@/features/editor/service/groupsStore';
import { docKey, reloadDoc, useDocs } from '@/features/editor/service/documents';
import { parseEnvLines } from '../dotnet/toolSettings';
import { cmdQuote, createResolver, MacroError, psQuote, splitTemplate, type MacroInput } from './macros';
import type { ExternalTool } from './model';

const looksLikePath = (p: string): boolean => /[\\/]/.test(p);
let last: { tool: ExternalTool; input: MacroInput } | null = null;
export const lastRun = (): { tool: ExternalTool; input: MacroInput } | null => last;

async function ensureTrusted(tool: ExternalTool): Promise<boolean> {
  if (!checkTrust(`External tool “${tool.name}”`)) return false; // Workspace Trust first (even for user-scope tools)
  if (tool.scope !== 'workspace') return true;
  const root = useWorkspace.getState().root ?? '';
  const key = `externalTools.trust:${normalizeKey(root)}`;
  const st = platform().store;
  if ((await st.get<boolean>(key).catch(() => false)) === true) return true;
  const { confirmBox } = await import('@/features/resx/resxDialogs');
  const ok = await confirmBox('Run workspace-scoped external tools?', 'This workspace defines external tools that start programs on your computer. Only continue if you trust the workspace. The choice is remembered for this workspace.', 'Trust and run');
  if (ok) await st.set(key, true);
  return ok;
}

async function reloadOpenFiles(): Promise<void> {
  const docs = useDocs.getState().docs;
  for (const p of allOpenPaths()) if (!docs[docKey(p)]?.dirty) await reloadDoc(p).catch(() => undefined);
}

async function promptValue(label: string): Promise<string | undefined> {
  const { promptDialog } = await import('@/features/explorer/dialogsUi');
  return promptDialog({ title: 'External Tool', label, ok: 'Run' });
}

export interface PreparedCommand { command: string; args: string[]; cwd?: string; env: Record<string, string>; display: string }

/** Expands macros per argument (never re-splits expanded text) and resolves the program. Throws MacroError with a readable message. */
export async function prepare(tool: ExternalTool, input: MacroInput): Promise<PreparedCommand> {
  const r = await createResolver(input, promptValue);
  let program = (await r.expand(tool.program)).trim();
  if (!program) throw new MacroError('The tool has no program configured.');
  if (!looksLikePath(program)) {
    const found = await platform().process.which(program).catch(() => null);
    if (!found) throw new MacroError(`“${program}” was not found on PATH. Set the full path in Settings ▸ Tools ▸ External Tools.`);
    program = found;
  }
  const args: string[] = [];
  for (const tok of splitTemplate(tool.args)) { const v = await r.expand(tok); if (v !== '' || tok === '') args.push(v); }
  const cwdRaw = tool.cwd.trim() ? (await r.expand(tool.cwd.trim())).trim() : '';
  const cwd = cwdRaw || (input.path ? dirname(input.path) : useWorkspace.getState().root);
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(parseEnvLines(tool.env))) env[k] = await r.expand(v);
  const display = [program, ...args].map(cmdQuote).join(' ');
  if (tool.throughShell) {
    const sh = (await platform().process.which('pwsh').catch(() => null)) ?? (await platform().process.which('powershell').catch(() => null));
    if (!sh) throw new MacroError('“Run through shell” needs PowerShell (pwsh / powershell) on PATH.');
    return { command: sh, args: ['-NoProfile', '-Command', `& ${psQuote(program)} ${args.map(psQuote).join(' ')}`.trim()], cwd, env, display };
  }
  return { command: program, args, cwd, env, display };
}

export async function runTool(tool: ExternalTool, input: MacroInput = {}): Promise<void> {
  last = { tool, input };
  if (!(await ensureTrusted(tool))) return;
  let cmd: PreparedCommand;
  try {
    if (tool.saveAll) await EditorService.saveAll();
    cmd = await prepare(tool, input);
  } catch (e) {
    if (e instanceof MacroError && e.message === 'Cancelled.') return;
    notify({ kind: 'error', title: `${tool.name}: cannot run`, message: e instanceof Error ? e.message : String(e) });
    return;
  }
  const done = async (): Promise<void> => { if (tool.reload) await reloadOpenFiles(); };
  try {
    switch (tool.output) {
      case 'output': {
        const { startCustomRun } = await import('../run/runService');
        startCustomRun({ key: `externalTool:${tool.id}`, title: tool.name, command: cmd.command, args: cmd.args, cwd: cmd.cwd ?? '', env: cmd.env, commandLine: cmd.display, onEnd: () => void done() });
        return;
      }
      case 'hidden': {
        const r = await platform().process.run({ command: cmd.command, args: cmd.args, cwd: cmd.cwd, env: cmd.env, timeoutMs: 10 * 60 * 1000 });
        await done();
        if (r.code === 0) notify({ kind: 'success', title: `${tool.name} finished`, timeoutMs: 2500 });
        else notify({ kind: 'error', title: `${tool.name} failed (exit code ${r.code ?? '?'})`, message: (r.stderr || r.stdout).trim().split(/\r?\n/).slice(0, 6).join('\n') || undefined });
        return;
      }
      case 'detached': {
        const h = await platform().process.spawn({ command: cmd.command, args: cmd.args, cwd: cmd.cwd, env: cmd.env, killTreeOnExit: false });
        notify({ kind: 'info', title: `${tool.name} started`, timeoutMs: 1800 });
        if (tool.reload) void h.exited.then(done);
        return;
      }
      case 'terminal': {
        const { terminals, getPty, useTerminals } = await import('../terminal/terminalStore');
        const id = await terminals.create({ cwd: cmd.cwd });
        if (!id) throw new Error('Could not open a terminal tab.');
        const { useLayout } = await import('@/state/layout.store');
        useLayout.getState().showToolWindow('terminal');
        const profile = useTerminals.getState().tabs.find((t) => t.id === id)?.profileId ?? '';
        const ps = /pwsh|powershell/i.test(profile);
        const line = ps ? `& ${[cmd.command, ...cmd.args].map(psQuote).join(' ')}` : [cmd.command, ...cmd.args].map(cmdQuote).join(' ');
        const envPrefix = Object.entries(cmd.env).map(([k, v]) => (ps ? `$env:${k}=${psQuote(v)}; ` : `set "${k}=${v.replace(/"/g, '')}" && `)).join('');
        getPty(id)?.write(`${envPrefix}${line}\r`);
        return;
      }
    }
  } catch (e) {
    notify({ kind: 'error', title: `${tool.name}: failed to start`, message: e instanceof Error ? e.message : String(e) });
  }
}
