import { DEFAULT_COLOR_VAR, DEFAULT_STYLES, type CategoryId, type CategoryStyle, type ThemeColors } from '../types';
import type { DiagConfig } from '../config';

/**
 * Pure CSS generation for the diagnostics look. Selectors were verified against monaco-editor 0.58
 * (see docs/DIAGNOSTICS_APPEARANCE.md): `.squiggly-{error,warning,info,hint}` are *background* decorations (empty overlay
 * divs → no text-decoration possible), `.squiggly-unnecessary` likewise, while `.squiggly-inline-unnecessary` /
 * `.squiggly-inline-deprecated` are inline text spans. Customised error/warning/info/hint squiggles are therefore
 * switched off natively and redrawn through our own inline class `.kk-dx-<cat>` (see editorLayer.ts).
 */
export const LAYERED: readonly CategoryId[] = ['error', 'warning', 'info', 'hint'];
const px = (n: number): string => `${n}px`;

/** True when the category still has Monaco's native look (nothing is generated / decorated for it). */
export function isNativeLook(cat: CategoryId, st: CategoryStyle, theme: 'dark' | 'light'): boolean {
  const d = DEFAULT_STYLES[cat];
  const c = st[theme];
  return st.underline === d.underline && st.thickness === d.thickness && st.offset === d.offset && st.strike === d.strike && st.italic === d.italic && st.bold === d.bold
    && st.opacity === d.opacity && st.box === d.box && !c.underline && !c.strike && !c.text && !c.background && !c.border;
}

function colorVars(cat: CategoryId, c: ThemeColors): string {
  const u = `--kk-dx-${cat}-underline`;
  return [
    `${u}:${c.underline ?? DEFAULT_COLOR_VAR[cat]}`,
    `--kk-dx-${cat}-strike:${c.strike ?? `var(${u})`}`,
    `--kk-dx-${cat}-text:${c.text ?? 'inherit'}`,
    `--kk-dx-${cat}-bg:${c.background ?? 'transparent'}`,
    `--kk-dx-${cat}-border:${c.border ?? `var(${u})`}`,
    `--kk-dx-${cat}-overview:${c.overview ?? `var(${u})`}`,
  ].join(';');
}

/** Declarations for an inline span (underline / strike / colors / weight). */
function textDecl(cat: CategoryId, st: CategoryStyle, c: ThemeColors, withOpacity: boolean): string {
  const v = (n: string): string => `var(--kk-dx-${cat}-${n})`;
  const ul = st.underline !== 'none';
  const separateStrike = st.strike && ul && !!c.strike && c.strike !== c.underline;
  const lines = [ul ? 'underline' : '', st.strike && !separateStrike ? 'line-through' : ''].filter(Boolean);
  const d: string[] = [];
  if (lines.length) {
    d.push(`text-decoration-line:${lines.join(' ')}`, `text-decoration-style:${ul ? st.underline : 'solid'}`, `text-decoration-color:${ul ? v('underline') : v('strike')}`, `text-decoration-thickness:${px(st.thickness)}`, `text-underline-offset:${px(st.offset)}`, 'text-decoration-skip-ink:none');
  } else d.push('text-decoration:none');
  if (separateStrike) d.push(`background-image:linear-gradient(${v('strike')},${v('strike')})`, 'background-repeat:no-repeat', `background-size:100% ${px(st.thickness)}`, 'background-position:0 56%');
  if (c.text) d.push(`color:${v('text')}`);
  if (c.background) d.push(`background-color:${v('bg')}`);
  if (st.box) d.push(`box-shadow:inset 0 0 0 1px ${v('border')}`, 'border-radius:2px');
  if (st.italic) d.push('font-style:italic');
  if (st.bold) d.push('font-weight:700');
  if (withOpacity && st.opacity !== 1) d.push(`opacity:${st.opacity}`);
  return d.join(';');
}

export function buildCss(cfg: DiagConfig): string {
  const out: string[] = [];
  const vars: string[] = [];
  for (const cat of Object.keys(cfg.styles) as CategoryId[]) {
    const st = cfg.styles[cat];
    const c = st[cfg.theme];
    vars.push(colorVars(cat, c));
    if (isNativeLook(cat, st, cfg.theme)) continue;
    if (LAYERED.includes(cat)) {
      out.push(`.monaco-editor .squiggly-${cat}{background:none!important;border-bottom:none!important}`);
      out.push(`.monaco-editor .kk-dx-${cat}{${textDecl(cat, st, c, true)}}`);
    } else if (cat === 'unnecessary') {
      out.push('.monaco-editor .squiggly-unnecessary{border-bottom:none!important}');
      out.push(`.monaco-editor.showUnused .squiggly-inline-unnecessary{${textDecl(cat, st, c, true)}}`);
    } else {
      out.push(`.monaco-editor.showDeprecated .squiggly-inline-deprecated{${textDecl(cat, st, c, true)}}`);
    }
  }
  out.push(`:root{${vars.join(';')};--kk-dx-inline-opacity:${cfg.inline.opacity}}`);
  // Gutter glyphs (only emitted by the layer when enabled).
  const g = (cat: CategoryId): string => `var(--kk-dx-${cat}-underline)`;
  out.push(
    '.monaco-editor .kk-dx-glyph::before{content:"";display:block;width:9px;height:9px;margin:5px auto 0}',
    `.monaco-editor .kk-dx-glyph-error::before{border-radius:50%;background:${g('error')}}`,
    `.monaco-editor .kk-dx-glyph-warning::before{background:${g('warning')};clip-path:polygon(50% 0,100% 100%,0 100%)}`,
    `.monaco-editor .kk-dx-glyph-info::before{border-radius:50%;border:2px solid ${g('info')};box-sizing:border-box}`,
    `.monaco-editor .kk-dx-glyph-hint::before{width:5px;height:5px;margin-top:7px;border-radius:50%;background:${g('hint')}}`,
  );
  // Inline messages (“error lens”).
  out.push(
    '.monaco-editor .kk-dx-msg{opacity:var(--kk-dx-inline-opacity);font-style:italic;margin-left:2.5ch;pointer-events:none;user-select:none}',
    `.monaco-editor .kk-dx-msg-error{color:${g('error')}}`,
    `.monaco-editor .kk-dx-msg-warning{color:${g('warning')}}`,
    `.monaco-editor .kk-dx-msg-info{color:${g('info')}}`,
    `.monaco-editor .kk-dx-msg-hint{color:${g('hint')}}`,
  );
  return out.join('\n');
}
