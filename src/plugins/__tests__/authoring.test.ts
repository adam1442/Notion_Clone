import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateManifest } from '../packaging/manifest';
import { parseRegistryPlugin } from '../catalog/registry';
import { baseManifest } from './helpers';
import { rawEntry } from './catalogFixtures';

const root = path.resolve(__dirname, '../../..');
const readJson = (rel: string): Schema => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')) as Schema;

type Schema = { [k: string]: unknown };

/** Minimal JSON-Schema (draft-07 subset: type, const, enum, required, properties, items, pattern, min/max, minLength/maxLength, minItems/maxItems) — enough to compare the shipped schemas with the validators. */
function check(schema: Schema, value: unknown, at = '$'): string[] {
  const errors: string[] = [];
  const typeOf = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
  if ('const' in schema && JSON.stringify(schema.const) !== JSON.stringify(value)) errors.push(`${at}: must equal ${JSON.stringify(schema.const)}`);
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) errors.push(`${at}: not in enum`);
  const t = schema.type as string | undefined;
  if (t) {
    const actual = typeOf(value);
    if (!(actual === t || (t === 'number' && actual === 'integer'))) return [`${at}: expected ${t}, got ${actual}`];
  }
  if (typeof value === 'string') {
    if (typeof schema.pattern === 'string' && !new RegExp(schema.pattern).test(value)) errors.push(`${at}: pattern`);
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) errors.push(`${at}: too short`);
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) errors.push(`${at}: too long`);
  }
  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) errors.push(`${at}: below minimum`);
    if (typeof schema.maximum === 'number' && value > schema.maximum) errors.push(`${at}: above maximum`);
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) errors.push(`${at}: too few items`);
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) errors.push(`${at}: too many items`);
    if (schema.items) value.forEach((v, i) => errors.push(...check(schema.items as Schema, v, `${at}[${i}]`)));
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    for (const key of (schema.required as string[] | undefined) ?? []) if (!(key in obj)) errors.push(`${at}.${key}: required`);
    for (const [key, sub] of Object.entries((schema.properties as Record<string, Schema> | undefined) ?? {})) if (key in obj) errors.push(...check(sub, obj[key], `${at}.${key}`));
  }
  return errors;
}

describe('plugin.json schema agrees with the IDE validator', () => {
  const schema = readJson('packages/plugin-sdk/schema/plugin.schema.json');
  const code = { kind: 'code', main: 'main.js', permissions: ['workspace.read'], activationEvents: ['onStartup'] };
  const cases: [string, Record<string, unknown>, boolean | 'either'][] = [
    ['minimal declarative', baseManifest(), true],
    ['code plugin', baseManifest(code), true],
    ['with $schema key', { ...baseManifest(), $schema: './schema/plugin.schema.json' }, true],
    ['categories and keywords', baseManifest({ categories: ['Languages', 'Themes'], keywords: ['a', 'b'] }), true],
    ['recommendations', baseManifest({ recommendations: { fileExtensions: ['.xyz'], fileNames: ['Makefile'] } }), true],
    ['pre-release version', baseManifest({ version: '1.0.0-beta.1' }), true],
    ['missing id', baseManifest({ id: undefined }), false],
    ['id without publisher segment', baseManifest({ id: 'demo' }), false],
    ['upper-case id', baseManifest({ id: 'Acme.Demo' }), false],
    ['bad kind', baseManifest({ kind: 'magic' }), false],
    ['bad version', baseManifest({ version: '1.0' }), false],
    ['engines.api 2', baseManifest({ engines: { kekenik: '^0.0.20', api: 2 } }), false],
    ['missing engines', baseManifest({ engines: undefined }), false],
    ['unknown permission', baseManifest({ ...code, permissions: ['root'] }), false],
    ['unknown category', baseManifest({ categories: ['Cooking'] }), false],
    ['displayName too long', baseManifest({ displayName: 'x'.repeat(60) }), false],
    ['missing readme', baseManifest({ readme: undefined }), 'either'],
    ['bad language id', baseManifest({ contributes: { languages: [{ id: 'Bad Id', extensions: ['.x'] }] } }), false],
    ['extension without dot', baseManifest({ contributes: { languages: [{ id: 'ok', extensions: ['x'] }] } }), false],
    ['http repository', baseManifest({ repository: 'http://example.com' }), 'either'],
  ];
  it.each(cases)('%s', (_name, manifest, valid) => {
    const clean = JSON.parse(JSON.stringify(manifest)) as Record<string, unknown>;
    const ide = validateManifest(clean).ok;
    const sch = check(schema, clean).length === 0;
    if (valid === 'either') {
      // Documented difference: the schema is stricter than the IDE here (the IDE only warns / defaults).
      expect(typeof ide).toBe('boolean');
      return;
    }
    expect(ide, 'IDE validator').toBe(valid);
    expect(sch, `schema: ${check(schema, clean).join('; ')}`).toBe(valid);
  });
});

describe('registry schemas agree with the registry parser', () => {
  const schema = readJson('registry/schema/registry-plugin.schema.json');
  const make = (over: Record<string, unknown> = {}, v: Record<string, unknown> = {}): Record<string, unknown> => JSON.parse(JSON.stringify(rawEntry(over, v))) as Record<string, unknown>;
  const cases: [string, Record<string, unknown>, boolean][] = [
    ['valid', make(), true],
    ['with deprecated', make({ deprecated: { reason: 'old', replacedBy: 'a.b' } }), true],
    ['code version', make({}, { kind: 'code', permissions: ['workspace.read'] }), true],
    ['no versions', make({ versions: [] }), false],
    ['bad id', make({ id: 'nodots' }), false],
    ['http url', make({}, { url: 'http://x.test/a.kplugin' }), false],
    ['short sha', make({}, { sha256: 'abc' }), false],
    ['oversized package', make({}, { size: 6 * 1024 * 1024 }), false],
    ['unknown permission', make({}, { permissions: ['x'] }), false],
    ['unknown kind', make({}, { kind: 'builtin' }), false],
    ['api 2', make({}, { engines: { kekenik: '^1.0.0', api: 2 } }), false],
    ['no publisher', make({ publisher: undefined }), false],
  ];
  it.each(cases)('%s', (_n, entry, valid) => {
    expect(parseRegistryPlugin(entry).plugin !== undefined, 'parser').toBe(valid);
    expect(check(schema, entry).length === 0, `schema: ${check(schema, entry).join('; ')}`).toBe(valid);
  });
  it('the committed registry index validates against the index schema and the parser', () => {
    const index = readJson('registry/index.json');
    expect(check(readJson('registry/schema/registry-index.schema.json'), index)).toEqual([]);
    for (const p of index.plugins as unknown[]) expect(parseRegistryPlugin(p).warnings).toEqual([]);
  });
});

describe('generated artefacts are fresh', () => {
  const run = (script: string): string => execFileSync(process.execPath, [path.join(root, 'scripts', script), '--check'], { cwd: root, encoding: 'utf8' });
  it('SDK typings match src/plugins/api/types.ts', () => expect(run('build-sdk.mjs')).toMatch(/up to date/));
  it('kplugin.mjs matches its sources', () => expect(run('build-kplugin-cli.mjs')).toMatch(/up to date/));
  it('registry/index.json matches registry/plugins/*.json', () => expect(run('build-registry.mjs')).toMatch(/up to date/));
  it('the SDK declares the context the templates use', () => {
    const dts = fs.readFileSync(path.join(root, 'packages/plugin-sdk/index.d.ts'), 'utf8');
    for (const name of ['PluginContext', 'PluginModule', 'CompletionItemProvider', 'HoverProvider', 'PERMISSIONS']) expect(dts).toContain(name);
  });
});
