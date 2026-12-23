// Usage: node scripts/make-sample-plugins.mjs — regenerates docs/plugins/samples/*.kplugin with the real `writeKPlugin`.
// The packages are Tier B (declarative, no code) so they are safe to hand to testers. Every package is re-read with `readKPlugin`
// before it is written, so a broken sample fails the script instead of the manual test.
import { build } from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const outDir = path.join(root, 'docs', 'plugins', 'samples');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kk-samples-'));
const bundle = path.join(tmp, 'kplugin.mjs');

await build({
  entryPoints: [path.join(root, 'src/plugins/packaging/kplugin.ts')],
  outfile: bundle,
  bundle: true,
  format: 'esm',
  platform: 'node',
  logLevel: 'error',
  alias: { '@': path.join(root, 'src') },
});
const { writeKPlugin, readKPlugin } = await import(pathToFileURL(bundle).href);

const iconSvg = (color, letter) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="${color}"/><text x="32" y="43" font-size="30" font-family="Arial" font-weight="700" text-anchor="middle" fill="#ffffff">${letter}</text></svg>`;

const glslReadme = `# GLSL Syntax (sample)

A **declarative** sample plugin for the Kekenik Code plugin manager. It adds a tiny GLSL language
(\`.vert\`, \`.frag\`, \`.glsl\`), a Monarch grammar, bracket rules and a few snippets — no code runs.

![logo](img/logo.svg)

## Try it

1. Install the package, review the dialog, enable the plugin.
2. Open a file named \`shader.frag\` — the status bar shows **GLSL (sample)**.
3. Disable the plugin: the language disappears from the status-bar language menu; enable it again and it returns.

## نکته (Persian)

این افزونه فقط برای آزمایش است و **هیچ کدی** اجرا نمی‌کند. زبان GLSL را با رنگ‌آمیزی ساده اضافه می‌کند.

| Extension | Purpose |
|-----------|---------|
| \`.vert\` | vertex shader |
| \`.frag\` | fragment shader |

- [x] grammar
- [x] snippets
- [ ] language server

> Raw HTML such as <script>alert(1)</script> is shown as text.
`;

const glslManifest = {
  schema: 1,
  id: 'samples.glsl-syntax',
  displayName: 'GLSL Syntax (sample)',
  version: '0.1.0',
  publisher: 'Kekenik Samples',
  description: 'Sample declarative plugin: GLSL language, grammar, snippets.',
  kind: 'declarative',
  engines: { kekenik: '^0.0.20', api: 1 },
  icon: 'icon.svg',
  readme: 'README.md',
  changelog: 'CHANGELOG.md',
  license: 'MIT',
  categories: ['Languages'],
  keywords: ['glsl', 'shader', 'opengl'],
  preview: true,
  contributes: {
    languages: [{ id: 'glsl-sample', label: 'GLSL (sample)', extensions: ['.vert', '.frag', '.glsl'], aliases: ['glsl'] }],
    grammars: [{ language: 'glsl-sample', path: 'syntaxes/glsl.monarch.json' }],
    languageConfigurations: [{ language: 'glsl-sample', path: 'language-configuration.json' }],
    snippets: [{ language: 'glsl-sample', path: 'snippets/glsl.json' }],
    configuration: { title: 'GLSL (sample)', properties: { 'glslSample.version': { type: 'string', default: '450', description: 'GLSL version directive inserted by snippets.' } } },
  },
};

const grammar = {
  defaultToken: '',
  tokenPostfix: '.glsl',
  keywords: ['if', 'else', 'for', 'while', 'return', 'discard', 'in', 'out', 'uniform', 'layout', 'void', 'struct', 'const'],
  typeKeywords: ['float', 'int', 'bool', 'vec2', 'vec3', 'vec4', 'mat3', 'mat4', 'sampler2D'],
  tokenizer: {
    root: [
      [/#\w+/, 'keyword.directive'],
      [/[a-zA-Z_]\w*/, { cases: { '@typeKeywords': 'type', '@keywords': 'keyword', '@default': 'identifier' } }],
      [/\d+\.?\d*([eE][+-]?\d+)?/, 'number'],
      [/\/\/.*$/, 'comment'],
      [/\/\*/, 'comment', '@comment'],
    ],
    comment: [
      [/[^/*]+/, 'comment'],
      [/\*\//, 'comment', '@pop'],
      [/[/*]/, 'comment'],
    ],
  },
};
// JSON cannot hold RegExp objects: Monarch JSON uses plain strings.
const toJson = (value) => JSON.stringify(value, (_k, v) => (v instanceof RegExp ? v.source : v), 2);

const glslFiles = {
  'plugin.json': JSON.stringify(glslManifest, null, 2),
  'icon.svg': iconSvg('#3a6fd8', 'G'),
  'img/logo.svg': iconSvg('#2d8a5b', 'GL'),
  'README.md': glslReadme,
  'CHANGELOG.md': '# Changelog\n\n## 0.1.0\n\n- First sample release.\n',
  'syntaxes/glsl.monarch.json': toJson(grammar),
  'language-configuration.json': JSON.stringify({ comments: { lineComment: '//', blockComment: ['/*', '*/'] }, brackets: [['{', '}'], ['[', ']'], ['(', ')']], autoClosingPairs: [['{', '}'], ['[', ']'], ['(', ')']] }, null, 2),
  'snippets/glsl.json': JSON.stringify({ 'Fragment shader': { prefix: 'fragshader', body: ['#version ${1:450}', 'out vec4 color;', 'void main() {', '\tcolor = vec4(${2:1.0});', '}'], description: 'Minimal fragment shader' } }, null, 2),
};

const addonManifest = {
  schema: 1,
  id: 'samples.glsl-extras',
  displayName: 'GLSL Extras (sample)',
  version: '1.0.0',
  publisher: 'Kekenik Samples',
  description: 'Depends on “GLSL Syntax (sample)” — use it to test the dependents warning when disabling or uninstalling.',
  kind: 'declarative',
  engines: { kekenik: '^0.0.20', api: 1 },
  icon: 'icon.svg',
  readme: 'README.md',
  categories: ['Snippets'],
  extensionDependencies: { 'samples.glsl-syntax': '^0.1.0' },
  contributes: { snippets: [{ language: 'glsl-sample', path: 'snippets/extras.json' }] },
};
const addonFiles = {
  'plugin.json': JSON.stringify(addonManifest, null, 2),
  'icon.svg': iconSvg('#b5542c', 'E'),
  'README.md': '# GLSL Extras\n\nRequires **GLSL Syntax (sample)**. Disable that plugin to see the “required by” confirmation.\n',
  'snippets/extras.json': JSON.stringify({ 'Uniform block': { prefix: 'ubo', body: ['layout(std140) uniform ${1:Block} {', '\t$0', '};'] } }, null, 2),
};

fs.mkdirSync(outDir, { recursive: true });
for (const [name, files] of [['samples.glsl-syntax-0.1.0.kplugin', glslFiles], ['samples.glsl-extras-1.0.0.kplugin', addonFiles]]) {
  const bytes = writeKPlugin(files);
  const contents = await readKPlugin(bytes); // throws with file/field on an invalid sample
  fs.writeFileSync(path.join(outDir, name), bytes);
  console.log(`wrote ${name}  ${bytes.length} bytes  id=${contents.manifest.id}  sha256=${contents.sha256.slice(0, 12)}…`);
}
fs.rmSync(tmp, { recursive: true, force: true });
