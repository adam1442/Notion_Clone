// Usage: node scripts/contrast-audit.mjs — WCAG contrast of the text tokens against the surface tokens (dark + light).
import fs from 'node:fs';
const themes = { dark: 'src/styles/themes/dark.css', light: 'src/styles/themes/light.css' };
const hex = (h) => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); };
const lum = (c) => { const [r, g, b] = hex(c).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const pairs = [['--text', 4.5], ['--text-2', 4.5], ['--accent', 3], ['--error', 3], ['--warn', 3], ['--ok', 3]];
const surfaces = ['--bg-canvas', '--bg-editor', '--bg-tool', '--bg-toolbar', '--bg-menu', '--bg-input'];
let bad = 0;
for (const [name, file] of Object.entries(themes)) {
  const css = fs.readFileSync(file, 'utf8');
  const vars = Object.fromEntries([...css.matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{3,6})\b/g)].map((m) => [m[1], m[2]]));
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
console.log(bad === 0 ? 'ALL PASS' : `${bad} below threshold`);
