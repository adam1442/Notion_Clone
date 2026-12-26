// Usage: node scripts/contrast-audit.mjs [theme.json ...] — WCAG contrast of the text tokens against the surface tokens (defaults: the built-in themes).
import fs from 'node:fs';
const files = process.argv.length > 2 ? process.argv.slice(2) : ['src/features/themes/builtin/islands-dark.json', 'src/features/themes/builtin/islands-light.json', 'src/features/themes/builtin/firouzeh-night.json', 'src/features/themes/builtin/ember-forge.json'];
const themes = Object.fromEntries(files.map((f) => [f.split(/[\\/]/).slice(-2).join('/'), f]));
const hex = (h) => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); };
const lum = (c) => { const [r, g, b] = hex(c).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const pairs = [['--text', 4.5], ['--text-2', 4.5], ['--accent', 3], ['--error', 3], ['--warn', 3], ['--ok', 3]];
// `--selection` / `--hover` carry text in list rows, chips and filter buttons (Plugin Manager, Settings tree): text must stay readable on them.
const surfaces = ['--bg-canvas', '--bg-editor', '--bg-tool', '--bg-toolbar', '--bg-menu', '--bg-input', '--selection', '--hover'];
let bad = 0;
for (const [name, file] of Object.entries(themes)) {
  const ui = JSON.parse(fs.readFileSync(file, 'utf8')).ui ?? {};
  const vars = Object.fromEntries(Object.entries(ui).filter(([, v]) => /^#[0-9a-fA-F]{3,6}$/.test(v)).map(([k, v]) => [`--${k}`, v]));
  for (const s of surfaces) {
    if (!vars[s]) continue;
    for (const [t, min] of pairs) {
      if (!vars[t]) continue;
      const r = ratio(vars[t], vars[s]);
      const ok = r >= min;
      if (!ok) bad++;
      console.log(`${ok ? 'PASS' : 'LOW '} ${name} ${t} ${vars[t]} on ${s} ${vars[s]} = ${r.toFixed(2)} (min ${min})`);
    }
  }
}
// GLSL semantic token colors (editor text) against the editor background.
const glslTypes = ['glslBuiltinFunction', 'glslBuiltinVariable', 'glslLayoutQualifier', 'glslStorageQualifier', 'glslSwizzle', 'glslExtension', 'macro', 'glslUniform', 'glslInput', 'glslOutput'];
for (const [name, file] of Object.entries(themes)) {
  const theme = JSON.parse(fs.readFileSync(file, 'utf8'));
  const background = theme.ui?.['bg-editor'];
  for (const type of glslTypes) {
    const value = theme.editor?.semanticTokenColors?.[type];
    const color = typeof value === 'string' ? value : value?.foreground;
    if (!color || !background) continue;
    const r = ratio(color, background);
    const ok = r >= 4.5;
    if (!ok) bad++;
    console.log(`${ok ? 'PASS' : 'LOW '} ${name} ${type} ${color} on editor ${background} = ${r.toFixed(2)} (min 4.5)`);
  }
}
console.log(bad === 0 ? 'ALL PASS' : `${bad} below threshold`);

// Profiler colour roles (--prof-*, views/profiler.css) on the surfaces the profiler paints on. Status roles are also used as
// text (4.5:1); series roles are graphics (3:1) and always carry a label. A failure sets the exit code.
const profCss = fs.readFileSync('src/features/profiler/views/profiler.css', 'utf8');
const profBlock = (selector) => Object.fromEntries([...(profCss.split(selector)[1] ?? '').split('}')[0].matchAll(/--prof-([a-z]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
const profTokens = { dark: profBlock('\n.kp-root {'), light: profBlock(":root[data-theme='light'] .kp-root {") };
const textRoles = new Set(['ok', 'warn', 'bad']);
let profBad = 0;
for (const [name, file] of Object.entries(themes)) {
  const theme = JSON.parse(fs.readFileSync(file, 'utf8'));
  const tokens = profTokens[/light/.test(name) ? 'light' : 'dark'];
  for (const surface of ['bg-raised', 'bg-tool', 'bg-menu', 'bg-input']) {
    const background = theme.ui?.[surface];
    if (!/^#[0-9a-fA-F]{6}$/.test(background ?? '')) continue;
    for (const [role, color] of Object.entries(tokens)) {
      const min = textRoles.has(role) ? 4.5 : 3;
      const r = ratio(color, background);
      if (r < min) profBad++;
      console.log(`${r >= min ? 'PASS' : 'LOW '} ${name} --prof-${role} ${color} on --${surface} ${background} = ${r.toFixed(2)} (min ${min})`);
    }
  }
}
console.log(profBad === 0 && Object.keys(profTokens.light).length === 9 ? 'PROFILER ALL PASS' : `PROFILER ${profBad} below threshold`);
if (profBad) process.exitCode = 1;
