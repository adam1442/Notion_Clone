# UI guide (Agent 32)

Single source for visual rules. Tokens: `src/styles/tokens.css` (theme-independent) and `src/styles/themes/{dark,light}.css` (color roles). Components: `src/ui/*`. CSS: `styles/ui.css` (controls, dialog, toast, tooltip, tabs, trees), `styles/menu.css`, `styles/monaco-skin.css`. Gallery: `#/dev/ui-kit` (all components and states, theme / density / corner switches) and `#/dev/menus` (menu models).

## Tokens

| Group | Tokens |
|---|---|
| Spacing (4 px grid) | `--space-1…8` = 4, 8, 12, 16, 20, 24, 28, 32 px |
| Type | `--fs-ui` 13, `--fs-small` 12, `--fs-caption` 11, `--fs-h3` 14, `--fs-h2` 16; `--lh-ui` 1.35; counts/times use `font-variant-numeric: tabular-nums` |
| Radii | `--r-control` 6, `--r-menu` 10, `--r-island` 10, `--r-tab` 8, `--r-chip` 999 (corner style `sharp` 2/4/4/3, `round` 8/14/14/10) |
| Metrics | `--row-h` 22/**24**/28, `--ctl-h` 24/**28**/32, `--menu-item-h` 24/**28**/32, `--tab-h` 26/**30**/34, `--ibtn` 22/**24**/28 (hit area `--ibtn-hit` 28) — density `compact/default/comfortable` |
| Elevation | borders (`--border-subtle/--border/--border-strong`) + one shadow `--elev`; no blur filters, no backdrop-filter |
| Motion | `--motion-fast` 80 ms, `--motion-base` 120 ms, `--ease-out`, `--ease-std`; `ui.animations: full | reduced | none` (`data-animations`), Power Save Mode / “Reduce motion” / `prefers-reduced-motion` force none |
| Surfaces | `--bg-canvas`, `--bg-tool` (island), `--bg-editor`, `--bg-popup` (menus, popups, toasts), `--bg-raised`, `--bg-input` |
| Text | `--text`, `--text-2`, `--text-disabled`, `--text-inverse`, `--accent-text` (links on surfaces; AA) |
| Accent | `--accent`, `--accent-fg`, `--accent-hover/-pressed/-subtle/-soft`; runtime-overridable (8 presets + custom, text color auto black/white) |
| Interaction | `--hover`, `--pressed`, `--selection` (active), `--selection-inactive` (unfocused panels), `--focus-ring` |
| Semantic | `--error`, `--warn`, `--ok`, `--info` |

Contrast (computed): `--text-2` on popup 4.99:1 dark / 6.36:1 light; `--accent-text` 5.56–5.89:1 dark, 5.02–5.92:1 light; white on `--accent` 4.56:1; `--error` dark on popup 4.77:1. `--text-disabled` is intentionally below AA (disabled controls are exempt).

## Components

| Component | Notes |
|---|---|
| `Button` | `variant` default / primary / secondary / ghost / danger / danger-solid, `size` sm/md/lg, `loading`. Height `--ctl-h`. Dialog footers: right-aligned, primary rightmost (`Dialog` handles Enter = primary, Esc = close) |
| `IconButton` | `icon`, `title` (tooltip + aria-label), `shortcut`, sizes `sm` 24 / `md` 28 hit / `lg` |
| `Input` / `.input` | height `--ctl-h`, 1 px border, focus = accent border + inset ring, `aria-invalid` = error. Messages: `.field-msg[data-kind]` |
| `Select` / `Dropdown` | Menu-based (no native `<select>` anywhere). `Select` takes `options`; `Dropdown` is a drop-in for `<select>` with `<option>` children and an `e.target.value` handler. Menu min-width = button width, radio check, filter above 12 options |
| `Switch` / `Checkbox` | Switch for boolean settings (`block` = label left, switch right); Checkbox for lists |
| `Dialog` | header (title + close), scrolling body, footer; max 100vh − 48; focus trap; focus returns on close |
| `Popup` | anchored popover on the popup surface; rows `.popup-row`, hint bar `.popup-footer` |
| Tooltip | `data-tooltip`, `data-tooltip-shortcut`, `data-tooltip-desc`, `data-tooltip-side`; one shared instance, 500 ms delay (60 ms between neighbours) |
| Toast | card (`.toast[data-kind]`), icon + title + message + actions + close |
| Tabs / trees | active indicator 2 px accent; selection active vs inactive via `:focus-within`; hover is CSS `:hover` only |
| Empty state / chips / kbd / skeleton / spinner / `.progress-thin` | `.empty-state`, `.chip`, `.kbd`, `.skeleton`, `.spinner` |

Do: use tokens only, `background-color`/`opacity`/`transform` transitions, `:hover` in CSS, `data-tooltip` for hints, whole-pixel positions for anything floating. Don't: `transition: all`, `backdrop-filter`, large blurred shadows, native `<select>`, colors/radii as literals, `scrollbar-width`/`scrollbar-color` (they disable the webkit scrollbar styling).

## Menus (`ui/ContextMenu.tsx`, `MenuRow.tsx`, `menuStore.ts`)

Spec as built: width min 220 / max 420; row 28 px (24 / 32 by density); panel padding 4 px so the rounded highlight is inset 4 px; columns **icon (20 px slot) · label · shortcut (dim, right) · chevron**; checked items show a check in the slot (or an accent frame around their icon); radio items (`radio: true, checked`) show a dot; disabled = 45 % opacity and no hover; `danger` turns red on hover; section headers (`menuHeader`, small dim, not upper-case); separators 1 px, margin 4/8; sticky footer (`sticky: 'bottom'`).
Interaction: Up/Down/Home/End/PageUp/PageDown, Left/Right (submenus), Enter/Space, **single-key mnemonics** (`&` in the label; Alt+key also), type-ahead (700 ms), auto filter field above 12 selectable top-level items (`options.filter: false` disables, `{ minItems }` changes it), submenu open delay 120 ms, **hover bridge** (safe triangle from the pointer to the submenu with a 280 ms grace, cancelled when the pointer enters the submenu), submenus flip left / up and clamp to the window, scroll chevrons when taller than the window, closes on blur / scroll / resize / Esc / outside pointerdown, focus returns to the opener, context-menu key and Shift+F10 open at the focused element (`menuInput.ts`).
Performance: geometry measured once per panel (one `offsetWidth/Height` read), whole-pixel position, rows memoised (hover re-renders two rows), `contain: layout paint`, animation = opacity + 3 px translate, 80 ms. **Open-to-first-frame timings** are recorded in a 20-sample ring buffer: call `__kkMenuPerf()` in DevTools (or the “Show menu-open timings” button on `#/dev/ui-kit`). *Numbers were not measured in this run (no browser) — record them from a Windows machine in the table below.*

| Menu | Items | Measured open→first frame |
|---|---|---|
| 14 items | | ⏭ |
| 100 items (filter + scroll) | | ⏭ |

### Content rules (enforced)
Title Case labels (small words `a an and as at but by for from in into of on or the to vs via with` stay lowercase unless first), “…” only when a dialog/input follows, the single character `…` (never `...`), no trailing punctuation, ≤ 48 characters, hint text may follow in `(parentheses)` or after ` — `. Order: primary → clipboard → navigation (Go To ▸) → refactor/generate → run/debug → VCS ▸ → tools → properties → destructive; ≤ ~12 top-level entries.
Auto-clean (`menuClean.ts`, runs on every open and keep-open refresh): collapses/trim separators, drops headers without items, hides empty submenus, hides disabled items per `ui.menus.showDisabled` (`dim` default: only items flagged `hideWhenDisabled` vanish; `hide`: all), guesses an icon from the leading verb (`menuIcons.ts`) when none is given.
Lint: `menuLint.ts` (dev builds: `console.warn` once per problem on open) and `scripts/menu-lint-scan.ts` (static, every `label:` literal in files that build menus; `MENU_SCAN_FIX=1` rewrites them). Run: `node scripts/run-vite-check.mjs scripts/menu-lint-scan.ts` (currently 0 issues over 500 labels) and `node scripts/run-vite-check.mjs scripts/agent32-checks.ts` (15 pure-logic checks) and `node scripts/agent32-dom-check.mjs` (needs `npm i --no-save jsdom`; drives the real menu + dropdown).

### Adding a menu
```ts
showContextMenu(e, () => [
  actionItem('code.rename', { label: 'Rename…' }),     // shortcut + enabled state from the action registry
  menuSeparator('s1'),
  { id: 'copy', label: '&Copy Path', icon: 'copy', run },
  { id: 'wrap', label: 'Word Wrap', checked: wrap, keepOpenOnClick: true, run: toggle }, // builder is re-run after each click
  { id: 'del', label: 'Delete…', danger: true, run: confirmDelete },
]);
```
Use a builder function when anything has `keepOpenOnClick`. Dynamic labels (file names, option values): pass `{ dynamic: true }` to skip the lint. Escape a literal `&` as `&&`.

### Adding a dialog / dropdown / setting
Dialog: `<Dialog open title onClose buttons={[{id,label,primary,onClick}]}>…</Dialog>`; first input is focused, Enter runs the primary button. Dropdown: `<Select options value onChange />`. Settings: add a `d('ui.something', 'boolean' | 'enum' | …, default, 'Title', APPEARANCE, { group, description })` in `settings/definitions.ts`; the registry renders it (booleans as switches, enums as dropdowns); read it in `appearance.ts` if it must reach the DOM.

## Settings (Settings ▸ Appearance & Behavior ▸ Appearance)
Theme (Islands Dark / Islands Light / Sync with OS — existing), **Density**, **Accent color** (8 presets + Custom hex), **Corner style**, **Animations**, **Menus**: icons on/off, shortcuts on/off, mnemonics, unavailable items (dim / hide). All applied by `installAppearance()` through `data-density`, `data-corners`, `data-animations` and the `--accent*` variables; menu options via `ui/menuPrefs.ts`.

## DPI notes
Borders stay real 1 px borders (snapped to whole device pixels by Chromium at 125/150/175/200 %); separators use `border-top`; menus, popups and tooltips round their coordinates; icons are SVG with `geometricPrecision` on 16/20 px boxes. ⏭ verify on a 125 % and 150 % laptop (checklist “Agent 32”).
