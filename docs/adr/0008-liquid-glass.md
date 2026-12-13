# ADR-0008: Liquid-glass design system (visual restyle override)

Status: accepted (phase 8)

## Context

Phase 8 asks for a translucent "liquid glass" identity. The standing rule "never restyle earlier work" is **suspended for visual styling only**: behaviour, data model, keyboard maps, ARIA and public props must not change, and all existing tests pass unchanged (they do: 398 -> 434 tests, only additions).

## Decisions

1. **Two layers.** Content stays opaque paper; only controls are glass. Rationale: legibility and cost (`backdrop-filter` scales with area).
2. **One material, CSS-first.** A single `.glass` class (+ `glass-strong/accent`, `glass-e1..3`) serves `<GlassSurface>` and Radix portals. All CSS keys off `html[data-glass]`; `ui/glass/runtime.ts` is its only writer.
3. **Tier resolution** lives in pure `core/lib/glass.ts` (order in DESIGN.md), unit-tested branch by branch. forced-colors always wins; explicit user choice overrides reduced-transparency/contrast preferences (they are soft signals, the user is more specific) but not forced-colors or missing `backdrop-filter`.
4. **Refraction** via SVG `feImage` + `feDisplacementMap` in `backdrop-filter`, maps generated procedurally, cached by quantised (w,h,r) in one hidden `<svg>`, removed after 20 s unused. Feature probe renders an element and reads back the computed `backdrop-filter` (and requires Chromium). Chromatic aberration was skipped (optional in the brief).
5. **Glass preferences are NOT in `Prefs`.** They live in `localStorage` (`daftar.glass.v1`): rendering capability is per device, and this avoids a data-model/schema/export change.
6. **Ambient hue is cached in `localStorage`, not on the `Page`**, for the same reason (the brief said "cached on the Page"; that is a schema change). 60-entry LRU.
7. **Perf guard applies to `auto` only**; explicit choices are never silently overridden.
8. **`--surface-overlay` changed meaning**: it was the modal dim colour; it is now the opaque solid-glass fallback and the dim moved to `--backdrop-dim`. All four usages were updated.
9. **Nested glass is forbidden**; `check:nested-glass` = static CSS scan (backdrop-filter only in `styles/glass.css`) + live DOM check (Chromium) + forced-colors assertion.
10. Springs are generated at build time from `core/lib/spring.ts` into CSS `linear()` tokens (committed, with a test proving the file is current); cubic-bezier fallback via `@supports`.
11. The Design Gallery is behind `import.meta.env.DEV || MODE === 'gallery'`; the production bundle contains none of it.

## Not applicable here

The supplied archive is the **phase-5** tree: there is no Theme Studio (6C) and no desktop wrapper (phase 7). Therefore no phase-7 ADR/Mica change, no desktop splash, and no per-theme glass parameters beyond light/dark were made. Recorded in HANDOFF.md.

## Consequences

- Tokens are tuned by measurement (see DESIGN.md). + Glass JS ~4.7 KB gz, glass CSS ~1.9 KB gz (budget 12 KB). - Muted text on glass is stronger than the v1 muted colour; translucency is deliberately conservative (scrim-heavy) because AA over pure black/white is a hard requirement.
