# Design system v2 — Liquid Glass

> v2 restyles v1 (visual only; behaviour, data model, keyboard maps, ARIA and public props are untouched — ADR-0008).
> Foundations from v1 (spacing, type, neutrals, accents, focus) are kept in Part B below.

## Part A — Principles

1. **Two layers.** CONTENT = opaque "paper" (editor body, table/board/list cells and cards, code blocks, form text areas) with soft elevation. CONTROL = glass floating above it (sidebar panel, page top bar, database toolbar, bubble/table toolbars, slash menu, menus, popovers, tooltips, palette, dialogs, toasts, exit-focus pill).
2. **Legibility beats beauty.** Every glass surface carries a scrim layer; `npm run check:glass-contrast` proves AA on rendered pixels.
3. **Light is the material.** Edge light (rim), inner glow, rim refraction (full), backdrop blur+saturation, tint. No heavy gradients, no neon.
4. **One accent, restrained.** Colour enters via page cover/icon (ambient tint) and the single accent.
5. **Motion is physical.** Springs (`linear()`), origin-aware morphs, pointer light, press squish; all gated by `prefers-reduced-motion`.
6. **Degrade gracefully.** Full -> Reduced -> Off all look intentional (the visual suite covers all three).

## Material anatomy (text diagram)

```
 shadow: ambient + lift (e1 toolbar / e2 menu / e3 sheet)        <- identical in every tier
 +-- backdrop: [url(#lens)] blur(22) saturate(1.7) contrast(.82) brightness(1.04)   (full)
 |             blur(14) saturate(1.3) ...                                           (reduced)
 |             none -> opaque --surface-overlay                                      (off)
 +-- scrim  (contrast guarantee)   light oklch(.99 0 0 / .52) | dark oklch(.16 .01 270 / .56-.60)
 +-- tint   (default .50 / strong .74); reduced uses strong
 +-- ::before specular: radial glow following the pointer (full) or fixed top-start (reduced) + top sheen
 +-- edge light (inset shadows): top rim, bottom rim, inner rim. The light source is "top", never "start".
```

Files: `styles/glass.tokens.css` (OKLCH tokens, light/dark, solid fallbacks), `styles/glass.css` (the one material; everything keys off `html[data-glass]`), `styles/motion.css` + generated `motion.generated.css`, `ui/glass/*` (GlassSurface, filter registry, controller, env probes, perf guard, `useGlassMode`), `ui/ambient/*`.

Inside glass, neutral surface tokens are remapped to flat translucent fills (`--surface-raised`, `--surface-hover`, borders), so inputs, segmented controls and rows restyle without any nested `backdrop-filter`. Muted/secondary text on glass is lifted to `--neutral-11/12`. Dark-glass text-shadow: **not used** (not needed to reach AA).

## Tier behaviour

|                                       | full                      | reduced          | off                  |
| ------------------------------------- | ------------------------- | ---------------- | -------------------- |
| blur / saturation                     | 22px / 1.7                | 14px / 1.3       | none                 |
| SVG refraction (rim only, 10px scale) | Chromium/WebView2 only    | no               | no                   |
| specular                              | follows pointer (one rAF) | static           | none                 |
| tint                                  | translucent               | higher opacity   | opaque tokens        |
| ambient canvas                        | drifting                  | per user setting | solid canvas         |
| shadows / rim                         | yes                       | yes              | yes (same hierarchy) |

`auto` order (ADR-0008, unit-tested per branch): forced-colors -> off; reduced-transparency -> off; prefers-contrast:more -> reduced; no `backdrop-filter` -> off; Chromium + rendered SVG-filter probe -> full, else reduced. Explicit choices override the soft signals but never forced-colors or missing `backdrop-filter`. **Safari and Firefox get Reduced** (they ignore `url()` in `backdrop-filter`). Runtime guard: p95 frame time > 22 ms over 120 frames, twice in a row, once per session -> one tier down + dismissible toast with an Undo action; it applies to `auto` only.

## Measured contrast (`npm run check:glass-contrast`, real rendered pixels)

Worst pixel behind every text run / icon / placeholder of 9 glass components (toolbar, menu, tooltip, toast, tabs, palette, sheet with inputs, bubble toolbar, sidebar) over white, black, 1px checkerboard, saturated red/green/blue and a noisy gradient; 2 themes x 3 modes x fa (RTL) / en (LTR) = 3,570 measurements, all pass.

| theme/mode    | min text ratio (need 4.5) | min icon ratio (need 3) |
| ------------- | ------------------------- | ----------------------- |
| light/full    | 4.67                      | 4.83                    |
| light/reduced | 5.16                      | 5.16                    |
| light/off     | 5.18                      | 5.59                    |
| dark/full     | 4.91                      | 6.02                    |
| dark/reduced  | 4.86                      | 6.11                    |
| dark/off      | 5.72                      | 5.94                    |

Tuning the harness forced (not guesses): light scrim .40 -> .52 (muted text over pure black measured 4.07), dark brightness .80 -> .70 and scrim .50 -> .56/.60 (accent link over pure white measured 4.44). Not covered: focus-ring visibility over each backdrop (double ring implemented, not measured), disabled controls (WCAG-exempt), 200 % zoom / 320 px reflow (not verified).

## Do / Don't

- DO use `glassClass()` / `<GlassSurface>` / the `.glass` class on Radix content. DON'T hand-write `backdrop-filter` (`check:nested-glass` fails).
- DO keep glass children flat (translucent fills). DON'T nest glass.
- DO put reading/typing on paper. DON'T put ambient behind long-form text.
- DO animate transform/opacity only. DON'T add permanent `will-change`.
- DO convey state with more than translucency (the selected tab keeps an accent underline).
- Radius is concentric: inner = outer - padding (menu items = 18 - 4).

## Dev tooling

Design Gallery: `npm run dev` -> `#/_design` (absent from production; `dist/index.html` has no gallery code). Query: `theme, lang, glass, bg, harness=1`. Its strings are dev tooling and intentionally not in the product catalogues. `npm run test:visual` = themes x {ltr, rtl} x {full, reduced, off} for shell, palette, menu, dialog, toolbar and bubble toolbar (threshold: 2 % of pixels, colour tolerance .2).

## Part B — Foundations (v1, unchanged)

**Language:** quiet, airy, editorial: Linear's precision with Notion's calm. Generous whitespace, almost no borders
(surfaces shift instead), soft layered shadows tinted by the neutral hue, **one** accent colour.

## Files

| File                    | Content                                                                    |
| ----------------------- | -------------------------------------------------------------------------- |
| `styles/tokens.css`     | Mode-independent: spacing, radius, type, motion, z-index, layout, density  |
| `styles/themes.css`     | Light/dark neutrals (12 steps), surfaces, text, semantic colours, shadows  |
| `styles/accents.css`    | **Generated** (`npm run gen:accents`): 9-step scale × 6 presets × 2 themes |
| `styles/base.css`       | Reset, focus ring, scrollbars, `.sr-only`, reduced-motion                  |
| `styles/typography.css` | Self-hosted Vazirmatn + Inter variable fonts, type defaults                |

## Tokens

- **Spacing** 4 px base: `--space-1…12` (4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96).
- **Radius** 6 / 8 / 12 / 16 / full. **Shadows** `--shadow-1…4`.
- **Type** ratio 1.200 from a 15 px body: 10.4, 12.5, 13.5, 15, 18, 21.6, 25.9, 31.1, 37.3. Editor body 16 px / 1.7.
  Stack: `"Vazirmatn", "Inter", system-ui, sans-serif`.
- **Motion** `--ease-out: cubic-bezier(.2,.8,.2,1)`; 120/180/260 ms. Under `prefers-reduced-motion` the durations collapse
  to ~0 and `base.css` neutralises all animation/transition durations.
- **Themes:** `html[data-theme="light|dark"]`; "system" is resolved in JS (inline script + `settingsStore`) and tracks the OS.
  `color-scheme` is set per theme so native controls match.
- **Accent presets:** indigo (default), blue, teal, green, rose, amber via `html[data-accent]`. Steps: 1–2 app tints,
  3–4 hover/selected surfaces, 5–6 borders, 7 solid fill (white text), 8 solid hover, 9 accent text. Steps 7 and 9 are
  _solved_ by the generator against contrast targets (≥ 4.6:1 white-on-solid, ≥ 6:1 text-on-app).
- **Density:** `html[data-density="compact"]` shrinks `--row-h` / control heights.

## Accessibility rules baked into the system

- Contrast: `scripts/check-contrast.ts` resolves every token pair for both themes × all 6 accents and fails CI under
  4.5:1 (3:1 for the focus ring). Currently 480/480 pass.
- Focus: `:focus-visible { outline: 2px solid var(--focus-color); outline-offset: 2px }`; only keyboard modality shows it.
- Logical properties only (`scripts/check-logical-css.ts` fails on `left/right`). Directional icons mirror via
  `html[dir='rtl']` rules (`.flip-rtl`, chevrons, breadcrumb separators).

## Primitives (`src/ui/`)

Button, IconButton (label required; tooltip is supplementary), Dialog (title + description required), DropdownMenu,
ContextMenu (share `MenuKit`, so one menu definition renders in both), Popover (label required), Tooltip, Toast,
Input, Kbd, EmojiPicker (local data, roving-focus grid), Skeleton, VisuallyHidden, SegmentedControl (radio group; swatch
variant). All are styled only with tokens; each is covered by `ui/ui.a11y.test.tsx` (behaviour + axe).
