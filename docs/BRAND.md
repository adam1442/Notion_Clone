# Daftar brand

## Mark

A bound notebook: a spine piece and a page piece separated by a gap, two text lines cut from the page. One idea, solid shapes, readable at 16 px, works in mono. In RTL contexts the mark mirrors (spine on the right, as on a Persian notebook) — `ui/brand/Logo.tsx` does this with `html[dir=rtl]`; the RTL wordmark SVG is pre-mirrored.

| File (`/branding`)                                                      | Use                                                                                                                                               |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `logo-mark.svg`, `-mono`, `-reversed`                                   | colour / single ink / on dark                                                                                                                     |
| `logo-wordmark-en.svg`, `logo-wordmark-fa.svg` (+ `-mono`, `-reversed`) | lockups; words are **outlined paths** (Inter 700 / Vazirmatn 700, shaped with HarfBuzz so Persian joins correctly), no live text                  |
| `app-icon.svg`                                                          | 1024 master: deep accent gradient base, translucent inner glass plate, specular rim, inner shadow. Feed to `npx tauri icon branding/app-icon.svg` |
| `app-icon-small.svg`                                                    | simplified for 16/24/32 px (no inner layer, larger mark)                                                                                          |
| `tray-icon.svg`                                                         | monochrome template glyph (black on transparent)                                                                                                  |

Regenerate wordmarks/icons: `python3 scripts/gen-branding.py` (needs `uharfbuzz fonttools brotli`), PNGs: `npm run gen:icons`. Layered PNG notes: the master is built from 4 layers (base gradient, inner shadow, plate, mark with drop shadow) so a designer can re-export them separately.

## Palette

Brand accent = indigo, `#5b5bd6` (accent-7, theme-color) with a 9-step scale generated and contrast-checked by `npm run gen:accents` / `check:contrast` (OKLCH hue ~275). The v1 generator is 9-step; an 11-step OKLCH scale was **not** produced this phase.

- Accent-filled: primary buttons, the selected-state underline, focus ring, the mark, empty-state accent forms, accent-tone glass.
- Must stay neutral: surfaces, body text, icons in menus/toolbars, borders, destructive actions (use danger tokens).

## Empty states

`ui/empty/EmptyState.tsx`: pages, favorites, trash, search, database, import. Glass-like plates (gradient + rim) with one accent form; each has title, one sentence, one primary action (fa/en in `i18n/*.glass.ts`). They render in the Design Gallery; they are **not yet wired** into the sidebar/database surfaces (those keep their existing hint text so behaviour and tests are unchanged).
