# DESIGN SPEC — Rider "Islands" imitation

Values are starting points; tune visually against the reference screenshots.

## Anatomy
- **Canvas** (`--bg-canvas`) is darker than the islands. **Islands** (`--bg-tool`, editor `--bg-editor`) are rounded rectangles (`--r-island` 10 px) separated by `--gap-island` (5 px). No divider lines between major panels.
- **Main toolbar** 40 px, integrated with the title bar; all empty space is `data-tauri-drag-region`. Left: hamburger, back/forward (disabled), Project widget (colored letter badge + name ▾), VCS widget (branch + name ▾). Right: Run widget (config ▾, Run ▶, Debug (disabled), Stop ■, ⋮), Search Everywhere, Settings, window controls (close hovers red `#e81123`).
- **Stripes** 40 px, rounded-square 32 px buttons; the active tool window is filled with the accent color (as in Rider's new UI). Left stripe: left windows (top) + bottom windows (lower group). Right stripe: right windows.
- **Tool window island**: 36 px header — title (with ▾ view switcher), header actions (locate / expand / collapse), options ⋮, hide —; body below. Default sizes: left 280, right 300, bottom 260. Splitters are 5 px gaps with a 6 px invisible hit area that highlights with the accent color on hover; double-click resets.
- **Editor island**: tab strip (rounded tabs, file icon, hover-close, modified dot), then content. Agent 1 renders `EditorIslandSlot`.
- **Status bar** 26 px, no island: breadcrumb left; widgets right (LSP, caret, EOL, encoding, indent, memory). Right-click toggles widgets.
- **Typography**: Inter 13 px UI (`--font-ui`), JetBrains Mono for code (`--font-mono`), Vazirmatn fallback for Persian. Focus ring: 2 px `--accent` outline.

## Tokens
Dark: `--accent #3574F0, --bg-canvas #17181A, --bg-editor #1E1F22, --bg-tool #2B2D30, --border #393B40, --text #DFE1E5, --text-2 #868A91, --hover #2E3035, --selection #2E436E, --error #F75464, --warn #E1A33D, --ok #5FAD65`.
Light: `--bg-canvas #EBECF0, --bg-editor #FFFFFF, --bg-tool #F7F8FA, --text #27282E, --text-2 #6C707E` (+ derived values in `themes/light.css`).
Radii: `--r-island 10, --r-control 6, --r-tab 8`. Spacing: `--gap-island 5`. Motion: `--motion-fast 80ms`; transitions are disabled by `prefers-reduced-motion` and by the `reduceMotion` setting (`html[data-reduce-motion=true]`).

## Performance constraints
No `backdrop-filter`, blur, large shadows or animated gradients (only the small menu shadow). Islands use `contain: layout paint`.

## Icons
Original 16×16 flat SVGs in `ui/icons/sprite.ts` (one inline sprite, `<use>` references): files (`.cs .csproj .fsproj .vbproj .sln .slnx .props .targets .json .xml .xaml .razor .cshtml .md .yml .editorconfig .gitignore .config`), folders (closed/open/src/test), project kinds, and code symbols (namespace, class, interface, struct, enum, record, method, property, field, event, constant, keyword). Generic UI glyphs come from `lucide-react` (ISC). Nothing is copied from JetBrains assets.


## Agent 32 addendum — tokens, density, menus

Rider “Islands” anatomy is unchanged (island radius `--r-island` 10, gap `--gap-island` 5, toolbar 40, status bar 26, stripe 40/32). New in this pass: spacing scale `--space-1…8`, type scale (13/12/11, headings 14/16), color roles (surface levels `--bg-canvas/-tool/-editor/-popup/-raised`, text, borders subtle/default/strong, accent family, selection active/inactive, `--focus-ring`, semantic error/warn/ok/info), one elevation `--elev`, density (`compact/default/comfortable`) and corner style (`sharp/default/round`) via tokens only. Menus: 20 px icon slot, 28 px rows, 4 px inset highlight, `--r-menu` 10. Full table and rules: `docs/UI_GUIDE.md`. Discrepancies still to check against screenshots (⏭): stray 1 px dividers between islands, title/toolbar row height at 125 % DPI, stripe button hit sizes at compact density.
