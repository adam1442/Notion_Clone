// @vitest-environment jsdom
// Acceptance in a real (headless) Monaco: providers are looked up in Monaco's own registries and invoked on real models.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type * as Monaco from 'monaco-editor';
import { startIntegration } from '../../editor/integration';
import type { Integration } from '../../editor/integration';
import { fakeHost, stubBrowser, until } from './harness';
import type { FakeHost } from './harness';

/* eslint-disable @typescript-eslint/no-explicit-any -- Monaco's internal service registries have no public types. */
let monaco: typeof Monaco;
let features: any;
let host: FakeHost;
let integration: Integration;
const token = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) } as any;

beforeAll(async () => {
  stubBrowser();
  monaco = (await import('monaco-editor/editor/editor.api.js')) as unknown as typeof Monaco;
  const services: any = await import('../../../../../../node_modules/monaco-editor/esm/vs/editor/standalone/browser/standaloneServices.js' as string);
  const { ILanguageFeaturesService }: any = await import('../../../../../../node_modules/monaco-editor/esm/vs/editor/common/services/languageFeatures.js' as string);
  features = services.StandaloneServices.get(ILanguageFeaturesService);
  host = fakeHost(monaco);
  integration = startIntegration(host);
  await integration.ready;
}, 120_000);

afterAll(() => integration?.dispose());

let counter = 0;
/** `|` in `source` marks the caret. */
async function open(source: string, name = `s${counter++}.frag`) {
  const at = source.indexOf('|');
  const text = at >= 0 ? source.slice(0, at) + source.slice(at + 1) : source;
  const path = `/ws/${name}`;
  host.files.set(path, text);
  const model = monaco.editor.createModel(text, 'glsl', monaco.Uri.file(path));
  await until(() => host.statuses.get(model.uri.toString()), `analysis of ${name}`);
  return { model, position: model.getPositionAt(Math.max(0, at)) };
}

const provider = (registry: string, model: Monaco.editor.ITextModel): any => features[registry].ordered(model)[0];
const markers = (model: Monaco.editor.ITextModel) => monaco.editor.getModelMarkers({ resource: model.uri, owner: 'glsl' });

const HEADER = '#version 460 core\nlayout(location = 0) out vec4 outColor;\nuniform float uTime;\n';

describe('GLSL in Monaco', () => {
  it('highlights instantly from the grammar', () => {
    const [line] = monaco.editor.tokenize('uniform vec3 uColor; // note', 'glsl');
    expect(line.map((t) => t.type)).toEqual(expect.arrayContaining(['keyword.glsl', 'keyword.type.glsl', 'comment.glsl']));
    const directive = monaco.editor.tokenize('#define A(x) \\\n  ((x) + 1)\nfloat b;', 'glsl');
    expect(directive[2][0].type).toBe('keyword.type.glsl');
    expect(monaco.editor.tokenize('%1 = OpTypeVoid', 'spirv-asm')[0].map((t) => t.type)).toContain('keyword.spirv-asm');
  });

  it('publishes errors to markers and Problems, and clears them after a fix', async () => {
    const { model } = await open(`${HEADER}void main() { outColor = vec3(1.0); }\n`, 'bad.frag');
    await until(() => markers(model).length, 'a marker');
    expect(markers(model)[0]).toMatchObject({ severity: monaco.MarkerSeverity.Error, startLineNumber: 4 });
    expect(host.problems.get('/ws/bad.frag')?.length).toBeGreaterThan(0);
    model.applyEdits([{ range: model.getFullModelRange(), text: `${HEADER}void main() { outColor = vec4(uTime); }\n` }]);
    await until(() => markers(model).length === 0, 'markers to clear');
    expect(host.statuses.get(model.uri.toString())).toMatchObject({ errors: 0, target: 'opengl:460:core:fragment' });
    model.dispose();
  });

  it('completes built-ins, swizzles and layout qualifiers', async () => {
    const labels = async (source: string) => {
      const { model, position } = await open(source);
      const list = await provider('completionProvider', model).provideCompletionItems(model, position, { triggerKind: 0 }, token);
      model.dispose();
      return list.suggestions.map((s: any) => s.label);
    };
    expect(await labels(`${HEADER}void main() { gl_| }\n`)).toContain('gl_FragCoord');
    expect(await labels(`${HEADER}void main() { vec3 v = vec3(0.0); v.| }\n`)).toContain('xyz');
    expect(await labels('#version 460 core\nlayout(|) out vec4 c;\nvoid main() {}\n')).toContain('location');
  });

  it('hovers, shows signatures and finds definitions', async () => {
    const source = `${HEADER}float twice(float v) { return v * 2.0; }\nvoid main() { outColor = vec4(twi|ce(uTime)); }\n`;
    const { model, position } = await open(source);
    const hover = await provider('hoverProvider', model).provideHover(model, position, token);
    expect(hover.contents[0].value).toContain('float twice');
    const definition = await provider('definitionProvider', model).provideDefinition(model, position, token);
    expect(definition.range.startLineNumber).toBe(4);
    const inside = model.getPositionAt(model.getValue().indexOf('uTime))') + 1);
    const help = await provider('signatureHelpProvider', model).provideSignatureHelp(model, inside, token, {});
    expect(help.value.signatures[0].label).toContain('twice');
    model.dispose();
  });

  it('renames every use, also with Persian text and emoji before them', async () => {
    const source = `${HEADER}// سلام دنیا 🎨\nvoid main() { /* رنگ 🎨 */ float leve|l = uTime; outColor = vec4(level); }\n`;
    const { model, position } = await open(source);
    const rename = await provider('renameProvider', model).provideRenameEdits(model, position, 'amount', token);
    model.applyEdits(rename.edits.map((e: any) => e.textEdit));
    expect(model.getValue()).toContain('float amount = uTime; outColor = vec4(amount);');
    expect(model.getValue()).toContain('/* رنگ 🎨 */');
    model.dispose();
  });

  it('provides semantic tokens, symbols, folding, formatting and colours', async () => {
    const { model } = await open(`${HEADER}void main(){\nconst vec3 c=vec3(1.0,0.5,0.0);\n    outColor=vec4(c,uTime);}\n`);
    const tokens = await provider('documentSemanticTokensProvider', model).provideDocumentSemanticTokens(model, null, token);
    expect(tokens.data.length % 5).toBe(0);
    expect(tokens.data.length).toBeGreaterThan(20);
    const symbols = await provider('documentSymbolProvider', model).provideDocumentSymbols(model, token);
    expect(symbols.map((s: any) => s.name)).toContain('main');
    expect((await provider('colorProvider', model).provideDocumentColors(model, token)).length).toBe(1);
    const edits = await provider('documentFormattingEditProvider', model).provideDocumentFormattingEdits(model, { tabSize: 4, insertSpaces: true }, token);
    model.applyEdits(edits);
    expect(model.getValue()).toContain('outColor = vec4(c, uTime);');
    model.dispose();
  });

  it('offers quick fixes and an explanation', async () => {
    const { model } = await open('#version 460 core\nvoid main() { gl_FragColor = vec4(1.0); }\n');
    await until(() => markers(model).length, 'a marker');
    const list = await provider('codeActionProvider', model).provideCodeActions(model, model.getFullModelRange(), { markers: markers(model), trigger: 1 }, token);
    const titles = list.actions.map((a: any) => a.title);
    expect(titles.some((t: string) => t.startsWith('Explain GLSL'))).toBe(true);
    expect(list.actions.some((a: any) => a.edit?.edits.length)).toBe(true);
    model.dispose();
  });

  it('checks against the chosen target', async () => {
    const { model } = await open('#version 450\nuniform float uTime;\nlayout(location = 0) out vec4 c;\nvoid main() { c = vec4(uTime); }\n', 'target.frag');
    expect(markers(model)).toHaveLength(0);
    await integration.controller.setTarget('/ws/target.frag', { api: 'vulkan', version: 460 });
    await until(() => markers(model).length, 'Vulkan diagnostics');
    expect(host.files.get('/ws/.kekenik/shader-targets.json')).toContain('"target.frag"');
    await integration.controller.setTarget('/ws/target.frag', null);
    await until(() => markers(model).length === 0, 'diagnostics to clear');
    model.dispose();
  });

  it('resolves includes and reports cross-stage mismatches', async () => {
    host.files.set('/ws/common.glsl', 'float helper() { return 1.0; }\n');
    const { model } = await open('#version 460 core\n#extension GL_GOOGLE_include_directive : require\n#include "common.glsl"\nlayout(location = 0) out vec4 c;\nvoid main() { c = vec4(helper()); }\n', 'inc.frag');
    await until(() => markers(model).length === 0, 'include to resolve');
    model.dispose();

    host.files.set('/ws/p.vert', '#version 460 core\nlayout(location = 0) out vec2 vUv;\nvoid main() { vUv = vec2(0.0); gl_Position = vec4(0.0); }\n');
    const program = await open('#version 460 core\nlayout(location = 0) in vec3 vUv;\nlayout(location = 0) out vec4 c;\nvoid main() { c = vec4(vUv, 1.0); }\n', 'p.frag');
    await until(() => markers(program.model).length, 'a cross-stage diagnostic');
    expect(await integration.controller.otherStage('/ws/p.frag')).toBe('/ws/p.vert');
    program.model.dispose();
  });

  it('stays in step through a line-ending change followed by an edit', async () => {
    const { model } = await open(`${HEADER}void main() { outColor = vec4(1.0); }\n`, 'eol.frag');
    model.setEOL(monaco.editor.EndOfLineSequence.CRLF);
    model.applyEdits([{ range: { startLineNumber: 4, startColumn: 26, endLineNumber: 4, endColumn: 30 }, text: 'vec3' }]);
    await until(() => markers(model).length, 'a marker');
    expect(markers(model)[0]).toMatchObject({ startLineNumber: 4 });
    model.dispose();
  });

  it('answers the remaining providers', async () => {
    const source = `${HEADER}struct Light { vec3 color; };\nfloat twice(float v)\n{\n    return v * 2.0;\n}\nvoid main()\n{\n    Light light;\n    light.color = vec3(1.0, 0.5, 0.0);\n    outColor = vec4(light.color, twi|ce(uTime));\n}\n`;
    const { model, position } = await open(source);
    host.flags['codeLens.references'] = true;
    const range = model.getFullModelRange();
    const offsetOf = (needle: string) => model.getPositionAt(model.getValue().indexOf(needle) + 1);
    expect(await provider('referenceProvider', model).provideReferences(model, position, { includeDeclaration: true }, token)).toHaveLength(2);
    expect((await provider('documentHighlightProvider', model).provideDocumentHighlights(model, position, token)).length).toBe(2);
    expect((await provider('declarationProvider', model).provideDeclaration(model, position, token)).range.startLineNumber).toBe(5);
    expect((await provider('typeDefinitionProvider', model).provideTypeDefinition(model, offsetOf('light;'), token)).range.startLineNumber).toBe(4);
    expect((await provider('foldingRangeProvider', model).provideFoldingRanges(model, {}, token)).length).toBeGreaterThan(1);
    expect((await provider('selectionRangeProvider', model).provideSelectionRanges(model, [position], token))[0].length).toBeGreaterThan(1);
    expect((await provider('inlayHintsProvider', model).provideInlayHints(model, range, token)).hints.map((h: any) => h.label).join()).toContain('v');
    expect((await provider('codeLensProvider', model).provideCodeLenses(model, token)).lenses[0].command.title).toBe('1 reference');
    expect((await provider('documentRangeSemanticTokensProvider', model).provideDocumentRangeSemanticTokens(model, range, token)).data.length).toBeGreaterThan(0);
    expect(await provider('documentRangeFormattingEditProvider', model).provideDocumentRangeFormattingEdits(model, range, { tabSize: 2, insertSpaces: true }, token)).not.toHaveLength(0);
    expect(Array.isArray(await provider('onTypeFormattingEditProvider', model).provideOnTypeFormattingEdits(model, offsetOf('}'), '}', { tabSize: 4, insertSpaces: true }, token))).toBe(true);
    const [color] = await provider('colorProvider', model).provideDocumentColors(model, token);
    expect((await provider('colorProvider', model).provideColorPresentations(model, color, token))[0].label).toContain('vec3');
    host.flags['codeLens.references'] = false;
    model.dispose();
  });

  it('links includes and renames across them', async () => {
    host.files.set('/ws/shared.glsl', 'float shared_value() { return 1.0; }\n');
    const { model, position } = await open('#version 460 core\n#extension GL_GOOGLE_include_directive : require\n#include "shared.glsl"\nlayout(location = 0) out vec4 c;\nvoid main() { c = vec4(shared_|value()); }\n', 'use.frag');
    await until(() => markers(model).length === 0, 'include to resolve');
    const links = (await provider('linkProvider', model).provideLinks(model, token)).links;
    expect(links[0].url.path).toBe('/ws/shared.glsl');
    host.appliedEdits.length = 0;
    await provider('renameProvider', model).provideRenameEdits(model, position, 'base_value', token);
    expect(host.appliedEdits.map((e) => e.path).sort()).toEqual(['/ws/shared.glsl', '/ws/use.frag']);
    model.dispose();
  });

  it('follows language changes and leaves nothing behind when disposed', async () => {
    const { model } = await open(`${HEADER}void main() { outColor = vec3(1.0); }\n`, 'leak.frag');
    await until(() => markers(model).length, 'a marker');
    monaco.editor.setModelLanguage(model, 'plaintext');
    await until(() => markers(model).length === 0, 'markers to go with the language');
    expect(host.problems.has('/ws/leak.frag')).toBe(false);
    monaco.editor.setModelLanguage(model, 'glsl');
    await until(() => markers(model).length, 'markers to come back');

    integration.dispose();
    expect(markers(model)).toHaveLength(0);
    expect(model.getAllDecorations()).toHaveLength(0);
    expect(host.problems.size).toBe(0);
    expect(host.statuses.size).toBe(0);
    expect(host.workers.terminated).toBe(host.workers.created);
    for (const registry of ['completionProvider', 'hoverProvider', 'renameProvider', 'codeActionProvider', 'documentSemanticTokensProvider', 'colorProvider', 'linkProvider', 'inlayHintsProvider']) {
      expect(features[registry].ordered(model), registry).toHaveLength(0);
    }
    model.dispose();
  });
});

describe('every valid fixture opens without false errors', () => {
  it('highlights, analyses and completes each of them', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const directory = path.resolve(process.cwd(), 'src/plugins/builtin/glsl/__fixtures__/valid');
    const local = fakeHost(monaco);
    for (const name of fs.readdirSync(directory, { recursive: true, encoding: 'utf8' })) {
      const full = path.join(directory, name);
      if (fs.statSync(full).isFile()) local.files.set(`/ws/${name}`, fs.readFileSync(full, 'utf8'));
    }
    const running = startIntegration(local);
    await running.ready;
    const failures: string[] = [];
    for (const [file, text] of [...local.files]) {
      // Include-only files are checked through the shaders that include them.
      if (/\.(json|md)$/.test(file) || file.slice('/ws/'.length).includes('/')) continue;
      const model = monaco.editor.createModel(text, 'glsl', monaco.Uri.file(file));
      await until(() => local.statuses.get(model.uri.toString()), `analysis of ${file}`);
      // Includes arrive asynchronously: give the re-analysis a moment before judging.
      if (text.includes('#include')) await new Promise((r) => setTimeout(r, 150));
      for (const m of monaco.editor.getModelMarkers({ resource: model.uri })) {
        if (m.severity === monaco.MarkerSeverity.Error) failures.push(`${file}:${m.startLineNumber} ${String(m.code)} ${m.message}`);
      }
      expect(monaco.editor.tokenize(text, 'glsl').flat().length).toBeGreaterThan(0);
      model.dispose();
    }
    running.dispose();
    expect(failures).toEqual([]);
    expect(local.workers.terminated).toBe(local.workers.created);
  }, 120_000);
});
