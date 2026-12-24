// The user-facing operations: provisioning, SPIR-V actions, matrix and workspace batches.
import { createElement } from 'react';
import { platform } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { chooseDialog, confirmDialog } from '@/features/project/dialogs';
import { clearExtraProblems, setExtraProblems } from '@/features/problems/extra';
import { getSetting } from '@/features/settings/api';
import { checkTrust, isTrusted } from '@/features/trust/trustCore';
import { basename, dirname, join } from '@/platform/path';
import { useLayout } from '@/state/layout.store';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { hasGlslExtension, stageFromFileName } from '../../engine/stage';
import { STAGE_FLAGS } from '../../toolchain/glslang';
import { installPackage, PACKAGES, uninstallPackage } from '../../toolchain/provision';
import type { InstallEnv } from '../../toolchain/provision';
import { rowsFromSpirvCross } from '../../toolchain/reflection';
import type { ReflectionRow } from '../../toolchain/reflection';
import * as spirv from '../../toolchain/spirv';
import { compileMatrix, compileShader, withTempDir } from '../../toolchain/validate';
import type { CompileOutcome, SourceFile } from '../../toolchain/validate';
import { activeController } from '../session';
import { compileContext, dataDir, detectTools, readSource, targetFor, toolMap, validationSettings } from './env';
import { appendOutput, useTools } from './store';
import type { BatchRow, ToolsTab } from './store';
import { linkOf, links, openView, viewPathFor, writeView } from './views';

export const TOOL_WINDOW = 'glsl.tools';

export function showTools(tab: ToolsTab): void {
  useTools.setState({ tab });
  useLayout.getState().showToolWindow(TOOL_WINDOW);
}

const info = (title: string, message: string): void => void notify({ kind: 'info', title, message, timeoutMs: 5000 });
const fail = (title: string, error: unknown): void => {
  const message = error instanceof Error ? error.message : String(error);
  appendOutput([{ kind: 'error', text: `${title}: ${message}` }]);
  notify({ kind: 'error', title, message });
};

export const activeShaderPath = (): string | null => {
  const path = EditorService.activePath;
  return path && hasGlslExtension(path) ? path : null;
};

async function guarded(title: string, work: () => Promise<void>): Promise<void> {
  try {
    if (!checkTrust('Shader tools')) return;
    await work();
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'AbortError')) fail(title, e);
  }
}

// --- provisioning ----------------------------------------------------------------------------------------------------

let installAbort: AbortController | null = null;
export const cancelInstall = (): void => installAbort?.abort();

export async function installTools(): Promise<void> {
  const p = platform();
  if ((await p.system.info()).os !== 'windows' || !p.updater) return info('Khronos shader tools', 'Automatic installation is available on Windows desktop only. Set tool paths in Settings ▸ GLSL.');
  if (installAbort) return showTools('provisioning');
  const size = Math.round(PACKAGES.reduce((sum, x) => sum + x.size, 0) / 1024 / 1024);
  const ok = await confirmDialog({
    title: 'Install Khronos shader tools',
    message: createElement(
      'div',
      { style: { whiteSpace: 'pre-line' } },
      `Download ${size} MB and install into <data>/tools/shader-tools:\n\n${PACKAGES.map((x) => `• ${x.title} ${x.version} — ${x.origin}`).join('\n')}\n\nEach download is verified against a SHA-256 pinned in the plugin.`,
    ),
    confirmLabel: 'Download and Install',
  });
  if (!ok) return;
  showTools('provisioning');
  const env: InstallEnv = { fs: p.fs, process: p.process, dataDir, updater: p.updater };
  installAbort = new AbortController();
  useTools.setState({ installError: null });
  const errors: string[] = [];
  for (const pkg of PACKAGES) {
    if (useTools.getState().installed.includes(pkg.id) || installAbort.signal.aborted) continue;
    try {
      await installPackage(env, pkg, (progress) => useTools.setState({ progress }), installAbort.signal);
      appendOutput([{ kind: 'info', text: `Installed ${pkg.title} ${pkg.version}; SHA-256 ${pkg.sha256} verified.` }]);
    } catch (e) {
      // One failing package (the SPIRV-Tools build can expire) must not block the other.
      if (!installAbort.signal.aborted) errors.push(`${pkg.title}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const cancelled = installAbort.signal.aborted;
  installAbort = null;
  useTools.setState({ progress: null, installError: errors.join('\n') || null });
  await detectTools();
  if (errors.length) fail('Shader tools installation', errors.join('; '));
  else if (!cancelled) notify({ kind: 'success', title: 'Shader tools installed', message: 'Downloads were verified against their pinned SHA-256.', timeoutMs: 6000 });
}

export async function uninstallTools(packageId: string): Promise<void> {
  const pkg = PACKAGES.find((x) => x.id === packageId);
  if (!pkg) return;
  if (!(await confirmDialog({ title: `Remove ${pkg.title}`, message: `Delete the installed copy of ${pkg.title}?`, confirmLabel: 'Remove' }))) return;
  const p = platform();
  await uninstallPackage({ fs: p.fs, process: p.process, dataDir }, pkg).catch((e) => fail('Remove shader tools', e));
  await detectTools();
}

// --- compile -----------------------------------------------------------------------------------------------------------

function report(source: SourceFile, outcome: CompileOutcome): void {
  appendOutput([
    ...(outcome.failure ? [{ kind: 'error' as const, text: outcome.failure }] : []),
    ...outcome.diagnostics.map((d) => ({
      kind: d.severity === 'error' ? ('error' as const) : ('info' as const),
      text: `${d.path}:${d.line}:${d.column}: ${d.severity}: ${d.message}`,
      path: d.path,
      line: d.line,
    })),
  ]);
  if (!outcome.ok) throw new Error(outcome.failure ?? `${basename(source.path)} did not compile. See Shader Tools ▸ Output.`);
}

/** Compiles into a temporary module and hands it to `use`. */
async function withModule<T>(path: string, debug: boolean, use: (spv: string, source: SourceFile, dir: string) => Promise<T>): Promise<T> {
  const source = await readSource(path);
  const ctx = compileContext();
  return withTempDir(ctx, async (dir) => {
    const spv = join(dir, 'module.spv');
    report(source, await compileShader(ctx, source, targetFor(source), validationSettings(), { spvOut: spv, debug }));
    return use(spv, source, dir);
  });
}

async function spvPathFor(path: string): Promise<string> {
  if (getSetting<string>('glsl.spirv.output') !== 'bin') return `${path}.spv`;
  const folder = join(dirname(path), 'bin');
  await platform().fs.mkdir(folder, true);
  return join(folder, `${basename(path)}.spv`);
}

async function compileToFile(path: string): Promise<{ out: string; size: number; verdict: spirv.SpirvVerdict | null }> {
  const source = await readSource(path);
  const ctx = compileContext();
  const out = await spvPathFor(path);
  const target = targetFor(source);
  report(source, await compileShader(ctx, source, target, validationSettings(), { spvOut: out }));
  return { out, size: (await ctx.fs.stat(out))?.size ?? 0, verdict: await spirv.validateSpv(ctx, out, target) };
}

export const compileCurrent = (path: string): Promise<void> =>
  guarded('Compile to SPIR-V', async () => {
    const { out, size, verdict } = await compileToFile(path);
    const message = `${out} — ${size} bytes, spirv-val: ${verdict ? verdict.message : 'not available'}`;
    appendOutput([{ kind: verdict && !verdict.ok ? 'error' : 'info', text: message }]);
    notify({ kind: verdict && !verdict.ok ? 'warning' : 'success', title: 'Compiled to SPIR-V', message, timeoutMs: 6000 });
  });

async function disassemblyOf(path: string): Promise<{ text: string; inputName: string }> {
  return withModule(path, true, async (spv, source) => ({ text: await spirv.disassemble(compileContext(), spv), inputName: `input.${STAGE_FLAGS[source.stage]}` }));
}

export const disassembleCurrent = (path: string): Promise<void> =>
  guarded('Disassemble SPIR-V', async () => {
    const viewPath = await viewPathFor(path, `${basename(path)}.spvasm`);
    const generate = async (): Promise<string> => {
      const { text, inputName } = await disassemblyOf(path);
      links.set(viewPath, {
        viewPath,
        sourcePath: path,
        map: spirv.lineMap(text, inputName),
        refresh: async () => writeView(viewPath, await generate()),
      });
      return text;
    };
    await openView(viewPath, await generate());
  });

/** Re-generates open disassembly views of a saved source file. */
export async function refreshViews(sourcePath: string): Promise<void> {
  for (const link of [...links.values()]) {
    if (link.sourcePath !== sourcePath) continue;
    if (!EditorService.getDocument(link.viewPath)) links.delete(link.viewPath);
    else if (isTrusted()) await link.refresh().catch((e) => appendOutput([{ kind: 'error', text: `Disassembly not refreshed: ${e instanceof Error ? e.message : String(e)}` }]));
  }
}

export const optimizeCurrent = (path: string, level: '-O' | '-Os'): Promise<void> =>
  guarded('Optimize SPIR-V', async () => {
    const out = (await spvPathFor(path)).replace(/\.spv$/, '.opt.spv');
    await withModule(path, false, async (spv) => {
      const ctx = compileContext();
      const r = await spirv.optimize(ctx, spv, level, out);
      const percent = r.before ? Math.round(((r.after - r.before) / r.before) * 100) : 0;
      const message = `spirv-opt ${level}: ${r.before} → ${r.after} bytes (${percent > 0 ? '+' : ''}${percent}%), written to ${out}`;
      appendOutput([{ kind: 'info', text: message }]);
      await openView(await viewPathFor(path, `${basename(path)}.opt.spvasm`), await spirv.disassemble(ctx, out));
      info('Optimized', message);
    });
  });

export const crossCompileCurrent = (path: string): Promise<void> =>
  guarded('Cross-compile', async () => {
    const id = await chooseDialog({ title: 'Cross-compile with SPIRV-Cross', options: spirv.CROSS_PRESETS.map((p) => ({ id: p.id, label: p.label })) });
    const preset = spirv.CROSS_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    await withModule(path, false, async (spv) => {
      const text = await spirv.crossCompile(compileContext(), spv, preset.options);
      await openView(await viewPathFor(path, `${basename(path)}.${preset.id}.${preset.extension}`), text);
    });
  });

export async function reflectCurrent(path: string): Promise<void> {
  try {
    let rows: ReflectionRow[] | null = null;
    let source = 'spirv-cross --reflect';
    if (toolMap()['spirv-cross'] && isTrusted()) {
      rows = await withModule(path, false, async (spv) => rowsFromSpirvCross(await spirv.reflectJson(compileContext(), spv)));
    } else {
      source = 'built-in engine (std140 / std430 computed by the editor)';
      const model = EditorService.getDocument(path)?.model;
      const controller = activeController();
      rows = model && controller ? await controller.request<ReflectionRow[]>('reflect', model) : null;
    }
    if (!rows) return info('Reflection', 'Open the shader in the editor first.');
    useTools.setState({ reflection: { path, source, rows } });
    showTools('reflection');
  } catch (e) {
    fail('Reflection', e);
  }
}

export const openSpv = (path: string): Promise<void> =>
  guarded('Open SPIR-V', async () => {
    if (!toolMap()['spirv-dis']) await detectTools();
    const text = await spirv.disassemble(compileContext(), path);
    await openView(await viewPathFor(path, `${basename(path)}.spvasm`), text);
    await EditorService.closeTab(path);
  });

export const assembleCurrent = (path: string): Promise<void> =>
  guarded('Assemble SPIR-V', async () => {
    const link = linkOf(path);
    const out = `${(link?.sourcePath ?? path).replace(/\.spvasm$/, '')}.spv`;
    await spirv.assemble(compileContext(), path, out);
    info('Assembled', out);
  });

// --- matrix and batches --------------------------------------------------------------------------------------------

export const validateMatrix = (path: string): Promise<void> =>
  guarded('Validate for all targets', async () => {
    const source = await readSource(path);
    showTools('validation');
    useTools.setState({ matrix: { path, rows: await compileMatrix(compileContext(), source, validationSettings()) } });
  });

const SKIP = new Set(['.git', 'bin', 'obj', 'node_modules', '.kekenik']);
const MAX_SHADERS = 2000;

export async function workspaceShaders(root: string): Promise<string[]> {
  const fs = platform().fs;
  const out: string[] = [];
  const queue = [root];
  while (queue.length && out.length < MAX_SHADERS) {
    const entries = await fs.readDir(queue.shift()!).catch(() => []);
    for (const e of entries) {
      if (e.kind === 'dir') {
        if (!SKIP.has(e.name)) queue.push(e.path);
      } else if (hasGlslExtension(e.path) && stageFromFileName(e.path)) out.push(e.path);
    }
  }
  return out.sort();
}

export const BATCH_OWNER = 'glslang-batch';
let batchAbort: AbortController | null = null;
export const cancelBatch = (): void => batchAbort?.abort();

async function batch(title: string, spv: boolean): Promise<void> {
  const root = useWorkspace.getState().root;
  if (!root) return info(title, 'Open a folder first.');
  if (batchAbort) return showTools('validation');
  const controller = (batchAbort = new AbortController());
  showTools('validation');
  clearExtraProblems(BATCH_OWNER);
  const rows: BatchRow[] = [];
  try {
    const files = await workspaceShaders(root);
    const publish = (running: boolean): void => useTools.setState({ batch: { title, done: rows.length, total: files.length, running, rows: [...rows] } });
    publish(true);
    for (const path of files) {
      if (controller.signal.aborted) break;
      const source = await readSource(path);
      const target = targetFor(source);
      const out = spv ? await spvPathFor(path) : undefined;
      const outcome = await compileShader(compileContext(), source, target, validationSettings(), { spvOut: out, signal: controller.signal });
      if (outcome.cancelled) break;
      const errors = outcome.diagnostics.filter((d) => d.severity === 'error');
      const warnings = outcome.diagnostics.length - errors.length;
      // Open shaders already list their findings through the live validator.
      if (!EditorService.getDocument(path)) {
        for (const file of new Set(outcome.diagnostics.map((d) => d.path))) {
          setExtraProblems(
            BATCH_OWNER,
            file,
            outcome.diagnostics
              .filter((d) => d.path === file)
              .map((d, i) => ({ id: `${BATCH_OWNER}:${file}:${i}`, source: 'glslang' as const, severity: d.severity, code: 'glslang', message: d.message, path: file, line: d.line, column: d.column, endLine: d.line, endColumn: d.endColumn })),
          );
        }
      }
      rows.push({
        path,
        ok: outcome.ok,
        summary: outcome.failure ?? (outcome.ok ? (warnings ? `${warnings} warning(s)` : 'ok') : `${errors.length} error(s): ${errors[0]?.message ?? ''}`),
        line: errors[0]?.line ?? 1,
      });
      publish(true);
    }
    publish(false);
  } finally {
    batchAbort = null;
  }
}

export const validateAll = (): Promise<void> => guarded('Validate All Shaders', () => batch('Validate all shaders', false));
export const compileAll = (): Promise<void> => guarded('Compile All to SPIR-V', () => batch('Compile all to SPIR-V', true));

/** Removes `<shader>.spv` / `<shader>.opt.spv` next to a shader or in its `bin/` folder — nothing else. */
export async function cleanOutputs(): Promise<void> {
  const root = useWorkspace.getState().root;
  if (!root) return info('Clean shader outputs', 'Open a folder first.');
  const fs = platform().fs;
  const found: string[] = [];
  for (const shader of await workspaceShaders(root)) {
    for (const folder of [dirname(shader), join(dirname(shader), 'bin')]) {
      for (const suffix of ['.spv', '.opt.spv']) {
        const file = join(folder, `${basename(shader)}${suffix}`);
        if (await fs.stat(file)) found.push(file);
      }
    }
  }
  if (!found.length) return info('Clean shader outputs', 'No compiled shader outputs were found.');
  if (!(await confirmDialog({ title: 'Clean shader outputs', message: `Delete ${found.length} .spv file(s)?\n\n${found.slice(0, 10).join('\n')}${found.length > 10 ? '\n…' : ''}`, confirmLabel: 'Delete' }))) return;
  for (const file of found) await fs.remove(file, { toTrash: true }).catch((e) => fail('Clean shader outputs', e));
  info('Clean shader outputs', `${found.length} file(s) removed.`);
}
