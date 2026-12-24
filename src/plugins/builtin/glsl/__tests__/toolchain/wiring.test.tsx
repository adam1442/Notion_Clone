// @vitest-environment jsdom
// The application wiring end to end: real Monaco + real controller + web platform with a fake process service.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type * as Monaco from 'monaco-editor';
import { listActions } from '@/actions/registry';
import { platform, startServices } from '@/app/services';
import { DisposableStore } from '@/core/disposable';
import { markerPipeline } from '@/features/diagnostics/markerPipeline';
import { useTrust } from '@/features/trust/trustCore';
import type { PluginContext } from '@/plugins/api/types';
import { toolWindows } from '@/shell/toolWindows';
import { setActiveController } from '../../app/session';
import { useTools } from '../../app/toolchain/store';
import { startIntegration } from '../../editor/integration';
import type { Integration } from '../../editor/integration';
import { fakeHost, stubBrowser, until } from '../editor/harness';
import { FakeProcessService } from './fakes';

let monaco: typeof Monaco;
let integration: Integration;
const store = new DisposableStore();
const published = new Map<string, readonly Monaco.editor.IMarkerData[]>();

const proc = new FakeProcessService((o) => {
  if (o.args[0] === '--version') return { stdout: 'Glslang Version: 11:16.7.0\n' };
  const input = o.args[o.args.length - 1];
  return { code: 2, stderr: `ERROR: ${input}:3:15: 'nope' : undeclared identifier \nERROR: ${input}:2: 'x' : only the external tool says this\n` };
});

beforeAll(async () => {
  stubBrowser();
  monaco = (await import('monaco-editor/editor/editor.api.js')) as unknown as typeof Monaco;
  await startServices();
  proc.path = { glslang: 'C:/tools/glslang.exe' };
  platform().process = proc;
  useTrust.setState({ trusted: true });
  vi.spyOn(markerPipeline, 'publish').mockImplementation((owner, model, markers) => void published.set(`${owner}|${model.uri.path}`, markers));
  vi.spyOn(markerPipeline, 'clearOwner').mockImplementation((owner, model) => void published.set(`${owner}|${model.uri.path}`, []));

  const host = fakeHost(monaco);
  host.publishMarkers = (model, markers) => (markers.length ? markerPipeline.publish('glsl', model, markers) : markerPipeline.clearOwner('glsl', model));
  integration = startIntegration(host);
  await integration.ready;
  setActiveController(integration.controller);
  const { startToolchain } = await import('../../app/toolchain/register');
  const ctx = { subscriptions: store, storage: { get: async () => true, set: async () => undefined } } as unknown as PluginContext;
  startToolchain(ctx, monaco);
}, 120_000);

afterAll(() => {
  integration?.dispose();
  vi.restoreAllMocks();
});

const owned = (owner: string, path: string) => published.get(`${owner}|${path}`) ?? [];

describe('toolchain wiring', () => {
  it('registers tool windows and only the commands whose tools exist', async () => {
    expect(toolWindows.get('glsl.tools')).toBeDefined();
    expect(toolWindows.get('glsl.preview')?.defaultVisible ?? false).toBe(false);
    await until(() => listActions().some((a) => a.id === 'glsl.compileSpirv'), 'tool commands');
    const ids = listActions().map((a) => a.id);
    expect(ids).toContain('glsl.tools.install');
    expect(ids).not.toContain('glsl.disassemble');
    expect(ids).not.toContain('glsl.crossCompile');
  });

  it('publishes external diagnostics, removes duplicates of the built-in ones and clears them on edit', async () => {
    const path = '/ws/wired.frag';
    const text = '#version 460\nlayout(location = 0) out vec4 c;\nvoid main() { c = vec4(nope); }\n';
    await platform().fs.mkdir('/ws', true);
    await platform().fs.writeBytes(path, new TextEncoder().encode(text));
    const model = monaco.editor.createModel(text, 'glsl', monaco.Uri.file(path));
    await until(() => owned('glslang', path).length, 'glslang markers');
    await until(() => owned('glslang', path).length === 2 && !owned('glsl', path).some((m) => m.startLineNumber === 3), 'deduplication');
    expect(owned('glslang', path).map((m) => [m.startLineNumber, m.source])).toEqual([[3, 'glslang'], [2, 'glslang']]);
    model.applyEdits([{ range: new monaco.Range(1, 1, 1, 1), text: ' ' }]);
    expect(owned('glslang', path)).toEqual([]);
    await until(() => owned('glsl', path).some((m) => m.startLineNumber === 3), 'built-in marker restored');
    model.dispose();
  });

  it('links output lines to the shader and runs a workspace batch into Problems', async () => {
    const { outputPath } = await import('../../app/toolchain/env');
    const run = { cwd: 'C:/w', sourcePath: 'C:/w/a.frag' };
    expect(outputPath(run, 'C:/data/tmp/x/input.frag')).toBe('C:/w/a.frag');
    expect(outputPath(run, './lib/common.glsl')).toBe('C:/w/lib/common.glsl');
    expect(outputPath(run, 'D:\\other\\b.glsl')).toBe('D:/other/b.glsl');
    expect(outputPath({}, 'x.frag')).toBeUndefined();

    const { useWorkspace } = await import('@/state/workspace.store');
    const { useExtraProblems } = await import('@/features/problems/extra');
    const { validateAll } = await import('../../app/toolchain/service');
    await platform().fs.mkdir('/batch/bin', true);
    for (const file of ['/batch/one.frag', '/batch/bin/skipped.frag', '/batch/notes.txt']) await platform().fs.writeBytes(file, new TextEncoder().encode('#version 460\nvoid main() {}\n'));
    useWorkspace.setState({ root: '/batch' });
    useTrust.setState({ trusted: true });
    await validateAll();
    expect(useTools.getState().batch).toMatchObject({ done: 1, total: 1, running: false, rows: [{ path: '/batch/one.frag', ok: false }] });
    expect(Object.keys(useExtraProblems.getState().owners['glslang-batch'] ?? {})).toHaveLength(1);
  });

  it('reflects with the built-in engine without spirv-cross and keeps disassembly views fresh', async () => {
    const { EditorService } = await import('@/features/editor/service/EditorService');
    const service = await import('../../app/toolchain/service');
    const { links } = await import('../../app/toolchain/views');
    const text = '#version 450\nlayout(set = 0, binding = 1) uniform U { float a; vec3 b; };\nlayout(location = 2) in vec2 uv;\nvoid main() {}\n';
    const model = monaco.editor.createModel(text, 'glsl', monaco.Uri.file('/ws/reflect.frag'));
    const refresh = vi.fn(async () => undefined);
    await platform().fs.writeBytes('/ws/reflect.frag', new TextEncoder().encode(text));
    const lookup = vi.spyOn(EditorService, 'getDocument').mockImplementation((path) => (path.startsWith('/ws/') ? ({ model } as never) : undefined));
    await until(() => owned('glslang', '/ws/reflect.frag').length, 'analysis');
    await service.reflectCurrent('/ws/reflect.frag');
    expect(useTools.getState().reflection).toMatchObject({ source: expect.stringContaining('built-in') });
    const rows = useTools.getState().reflection!.rows;
    expect(rows).toContainEqual({ category: 'Uniform block', name: 'U.b', type: 'vec3', layout: 'offset 16' });
    expect(rows).toContainEqual({ category: 'Input', name: 'uv', type: 'vec2', layout: 'location=2' });

    links.set('/ws/view.spvasm', { viewPath: '/ws/view.spvasm', sourcePath: '/ws/reflect.frag', map: { toAssembly: new Map(), toSource: new Map() }, refresh });
    await service.refreshViews('/ws/reflect.frag');
    expect(refresh).toHaveBeenCalledOnce();
    lookup.mockRestore();
    links.clear();
    model.dispose();
  });

  it('renders every tab of the Shader Tools window and the preview without WebGL', async () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    (globalThis as unknown as Record<string, unknown>).IntersectionObserver = class {
      observe() {}
      disconnect() {}
    };
    HTMLCanvasElement.prototype.getContext = () => null;
    const { default: ToolsPanel } = await import('../../app/toolchain/ToolsPanel');
    const { default: PreviewPanel } = await import('../../app/preview/PreviewPanel');
    const element = document.createElement('div');
    document.body.append(element);
    const root = createRoot(element);
    await act(async () => root.render(createElement(ToolsPanel)));
    for (const [tab, expected] of [['output', 'Clear'], ['validation', 'Validate All Shaders'], ['reflection', 'U.b'], ['provisioning', 'glslang']] as const) {
      await act(async () => useTools.setState({ tab }));
      expect(element.textContent).toContain(expected);
    }
    expect(element.querySelectorAll('[role="tab"]')).toHaveLength(4);
    await act(async () => root.render(createElement(PreviewPanel)));
    expect(element.textContent).toContain('WebGL2 is not available');
    await act(async () => root.unmount());
    element.remove();
  });

  it('removes everything on disable', () => {
    store.dispose();
    expect(toolWindows.get('glsl.tools')).toBeUndefined();
    expect(toolWindows.get('glsl.preview')).toBeUndefined();
    expect(listActions().filter((a) => a.category === 'GLSL' && a.menu?.path[1] === 'Shaders')).toEqual([]);
  });
});
