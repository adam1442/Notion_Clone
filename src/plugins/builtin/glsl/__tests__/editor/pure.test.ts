import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SEMANTIC_LEGEND, SEMANTIC_TOKEN_MODIFIERS, SEMANTIC_TOKEN_TYPES, tagLanguage } from '@/features/editor/monaco/semanticLegend';
import { validateManifest } from '@/plugins/packaging/manifest';
import { candidates, normalizePath, resolveIncludes } from '../../editor/includes';
import type { IncludeHost } from '../../editor/includes';
import { siblingsOf } from '../../editor/programs';
import { completesAfterSpace, overlaps } from '../../editor/providers';
import { parseOverrides } from '../../editor/severity';
import { describeTarget, parseTargetFile, resolveTarget } from '../../editor/targets';
import { TOKEN_TYPES } from '../../engine/service/semanticTokens';
import { remapTokens, TYPE_MAP } from '../../editor/tokens';
import { SHADER_TEMPLATES } from '../../app/templates';
import { analyzeSemantics } from '../../engine/service';
import legend from './legend.main.json';

describe('shared semantic legend', () => {
  it('keeps every index and bit position of main', () => {
    expect(SEMANTIC_TOKEN_TYPES.slice(0, legend.types.length)).toEqual(legend.types);
    expect(SEMANTIC_TOKEN_MODIFIERS.slice(0, legend.modifiers.length)).toEqual(legend.modifiers);
  });

  it('maps every engine token type onto a legend type', () => {
    for (const type of TOKEN_TYPES) expect(SEMANTIC_TOKEN_TYPES as readonly string[]).toContain(TYPE_MAP[type]);
  });

  it('tags GLSL tokens with lang-glsl', () => {
    const bit = 1 << SEMANTIC_TOKEN_MODIFIERS.indexOf('lang-glsl');
    const data = remapTokens(Uint32Array.from([0, 0, 3, TOKEN_TYPES.indexOf('uniform'), 0]), SEMANTIC_LEGEND);
    expect([...data]).toEqual([0, 0, 3, SEMANTIC_TOKEN_TYPES.indexOf('glslUniform'), bit]);
    expect(tagLanguage(Uint32Array.from([0, 0, 1, 0, 0]), 'glsl')[4]).toBe(bit);
  });

  it('every built-in theme colours every GLSL type', () => {
    const added = SEMANTIC_TOKEN_TYPES.slice(legend.types.length);
    for (const file of fs.readdirSync('src/features/themes/builtin')) {
      const theme = JSON.parse(fs.readFileSync(`src/features/themes/builtin/${file}`, 'utf8'));
      for (const type of added) expect(theme.editor.semanticTokenColors[type], `${file}: ${type}`).toBeDefined();
    }
  });
});

describe('includes and Workspace Trust', () => {
  const host = (trusted: boolean): IncludeHost => ({ workspaceRoot: () => 'C:/ws', isTrusted: () => trusted, includePaths: () => ['D:/sdk/include', '${workspaceFolder}/lib'], read: async (p) => (p.endsWith('x.glsl') ? 'ok' : null) });

  it('resolves dot segments and refuses to climb above the root', () => {
    expect(normalizePath('C:/ws/a/../b/./c.glsl')).toBe('C:/ws/b/c.glsl');
    expect(normalizePath('C:/../../etc')).toBeNull();
  });

  it('searches the file folder, workspace and include paths when trusted', () => {
    expect(candidates(host(true), 'C:/ws/s/a.frag', 'x.glsl', 'quote')).toEqual(['C:/ws/s/x.glsl', 'C:/ws/x.glsl', 'D:/sdk/include/x.glsl', 'C:/ws/lib/x.glsl']);
    expect(candidates(host(true), 'C:/ws/s/a.frag', 'x.glsl', 'angle')).not.toContain('C:/ws/s/x.glsl');
  });

  it('never leaves the workspace when untrusted, nor the allowed roots ever', () => {
    expect(candidates(host(false), 'C:/ws/s/a.frag', 'x.glsl', 'quote').every((p) => p.startsWith('C:/ws/'))).toBe(true);
    expect(candidates(host(false), 'C:/ws/a.frag', '../../secret.glsl', 'quote')).toEqual([]);
    expect(candidates(host(false), 'C:/ws/a.frag', 'D:/sdk/include/x.glsl', 'quote')).toEqual([]);
    expect(candidates(host(true), 'C:/ws/a.frag', 'C:/Users/me/key.txt', 'quote')).toEqual([]);
  });

  it('answers found and missing files', async () => {
    const answers = await resolveIncludes(host(true), [{ key: 'a', requester: 'C:/ws/a.frag', path: 'x.glsl', kind: 'quote' }, { key: 'b', requester: 'C:/ws/a.frag', path: 'no.glsl', kind: 'quote' }]);
    expect(answers).toEqual([{ key: 'a', path: 'C:/ws/x.glsl', text: 'ok' }, { key: 'b', path: null, text: null }]);
  });
});

describe('targets, programs and settings', () => {
  it('applies the documented precedence', () => {
    const file = parseTargetFile('{"default":{"api":"opengles","version":320},"files":{"a.frag":{"api":"vulkan"}}}');
    expect(resolveTarget(file, 'a.frag', { api: 'opengl', stage: 'vertex' })).toEqual({ api: 'vulkan', version: 320, stage: 'vertex' });
    expect(resolveTarget(parseTargetFile('not json'), 'a.frag', { version: 330 })).toEqual({ version: 330 });
    expect(describeTarget('opengl:460:core:fragment')).toBe('OpenGL 4.6 Core · Fragment');
    expect(describeTarget('opengles:300:es:tess_control')).toBe('OpenGL ES 3.0 · Tess Control');
  });

  it('groups sibling stages and honours user groups', () => {
    const folder = ['/w/a.vert', '/w/a.frag', '/w/b.frag', '/w/c.vs.glsl', '/w/c.fs.glsl'];
    expect(siblingsOf('/w/a.frag', folder, [], '/w')).toEqual(['/w/a.vert']);
    expect(siblingsOf('/w/c.vs.glsl', folder, [], '/w')).toEqual(['/w/c.fs.glsl']);
    expect(siblingsOf('/w/a.frag', folder, [{ name: 'x', files: ['a.frag', 'b.frag'] }], '/w')).toEqual(['/w/b.frag']);
  });

  it('parses severity overrides and editor helpers', () => {
    expect(parseOverrides({ GLSL6xxx: 'off', GLSL1xxx: 'default' }, ['GLSL3001 = warning', 'nonsense'])).toEqual({ GLSL6xxx: 'off', GLSL3001: 'warning' });
    expect(completesAfterSpace('layout(location = ')).toBe(true);
    expect(completesAfterSpace('float ')).toBe(false);
    const r = (a: number, b: number) => ({ startLineNumber: 1, startColumn: a, endLineNumber: 1, endColumn: b });
    expect(overlaps(r(1, 5), r(5, 8))).toBe(false);
    expect(overlaps(r(1, 6), r(5, 8))).toBe(true);
  });

  it('ships templates that analyse without errors', () => {
    for (const t of SHADER_TEMPLATES.filter((x) => x.stage !== 'unknown')) {
      const vulkan = !t.source.includes('460 core');
      const model = analyzeSemantics(t.source, { documentKey: `/n.${t.extension}`, target: vulkan ? { api: 'vulkan' } : {} });
      expect(model.diagnostics.filter((d) => d.severity === 'error').map((d) => `${t.id}: ${d.message}`)).toEqual([]);
    }
  });
});

describe('manifest', () => {
  it('is valid and claims .com only behind a content check', () => {
    const raw = JSON.parse(fs.readFileSync('src/plugins/builtin/glsl/plugin.json', 'utf8'));
    const result = validateManifest(raw, { allowBuiltin: true });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    const claimsCom = raw.contributes.languages.filter((l: { extensions: string[] }) => l.extensions.includes('.com'));
    expect(claimsCom).toHaveLength(1);
    expect(claimsCom[0].contentSniffer.length).toBeGreaterThan(0);
  });
});
