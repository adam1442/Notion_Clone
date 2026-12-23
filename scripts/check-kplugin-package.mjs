import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const schemaPath = new URL('../src/plugins/packages/schema.ts', import.meta.url);
const samplePath = new URL('../examples/plugins/toy-language.kplugin', import.meta.url);
const source = await readFile(schemaPath, 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const moduleUrl = `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`;
const { parseKPlugin } = await import(moduleUrl);
const sampleText = await readFile(samplePath, 'utf8');
const sample = parseKPlugin(sampleText);

assert.equal(sample.manifest.id, 'com.example.toy-language');
assert.equal(sample.contributes.languages[0].extensions[0], '.toy');
assert.equal(sample.contributes.languages[0].snippets[0].body, 'fn main() {\n  $0\n}');
const packageWithoutReadme = structuredClone(sample);
delete packageWithoutReadme.manifest.readme;
const normalizedWithoutReadme = parseKPlugin(JSON.stringify(packageWithoutReadme));
assert.doesNotThrow(() => parseKPlugin(JSON.stringify(normalizedWithoutReadme)));

const rejects = (value) => assert.throws(() => parseKPlugin(JSON.stringify(value)));
rejects({ ...sample, executable: 'alert(1)' });
rejects({
  ...sample,
  contributes: { languages: [{ ...sample.contributes.languages[0], extensions: ['.cs'] }] },
});
rejects({
  ...sample,
  contributes: { languages: [{ ...sample.contributes.languages[0], extensions: ['.toy', '.toy'] }] },
});
rejects({ ...sample, manifest: { ...sample.manifest, version: 'latest' } });
assert.throws(() => parseKPlugin('x'.repeat(256 * 1024 + 1)));

process.stdout.write('kplugin schema checks passed\n');
