# SIDEBAR — tool window stripes (Agent 31)

Right-click a stripe → checklist of **all** tool windows; checked = icon in the stripe. Everything is reachable even when hidden.

## Code map
| File | Role |
|---|---|
| `src/shell/toolWindows.ts` | `ToolWindowDescriptor` (+ `category`, `defaultVisible`, `description`), `TOOL_WINDOW_CATEGORIES` |
| `src/state/sidebar.ts` | **Pure** model: placement rules, `StripeConfig`, move/step, presets, migration, overflow split, capacity |
| `src/state/layout.store.ts` | `stripeConfig`, `sidebar {version,pending}`, `placeToolWindow`, `stepToolWindow`, `setStripeVisible(Set)`, `resetSidebar`, `finishMigration`, `anchorOf(id)` |
| `src/shell/ToolStripe.tsx` | The stripe: roving tabindex, DnD, overflow (ResizeObserver), “⋯ All Tool Windows” |
| `src/shell/sidebar/*` | `prefs.ts` (settings defs + hook), `sidebarState.ts` (effective visibility, workspace override), `sidebarActions.ts` (hide+Undo toast, presets…), `stripeMenu.ts` (all menu models), `StripeButton.tsx`, `stripeModel.ts`, `MigrationDialog.tsx`, `SidebarHost.tsx`, `SidebarSettingsPage.tsx`, `effects.ts` (auto preset), `register.ts` (actions/settings/page), `sidebarChecks.ts` |
| `src/ui/ContextMenu.tsx`, `menuStore.ts`, `menuFilter.ts` | `checked`, `keepOpenOnClick`, `header`, `pinned`, `sticky:'bottom'`, filter field, rebuild-on-click |
| `src/styles/sidebar.css` | All stripe + menu-addition styling (class based, tokens only) |

## Descriptor fields
```ts
toolWindows.register({ id, title, icon, anchor, stripeGroup, defaultSize, shortcutIndex?, component,
  category: 'Project' | 'Code' | 'Run & Debug' | 'Version Control' | 'Tools' | 'WPF & XAML' | 'Other',   // required
  defaultVisible?: boolean,   // default FALSE
  description?: string });    // tooltip line
```
**Defaults rule (for every future agent): a new tool window is hidden from the stripe unless it sets `defaultVisible: true`.** It is still reachable through Alt+N (`toolWindow.toggle.<id>` is generated automatically), View ▸ Tool Windows, Find Action (“Tool Window: <title>”), “⋯ All Tool Windows” and any `showToolWindow(id)` call (which then shows a *temporary* icon while it is open). Only set `defaultVisible: true` for something a typical user needs on day one. Currently true: Explorer, Commit, Git, Terminal, Run, Debug, Problems, Structure, Find (Search Results).

## Placement rules (`state/sidebar.ts`)
* `anchor` = where the panel opens (left / right / bottom island). `group` = top | bottom position in the stripe.
* Left stripe: `left` windows (group top | bottom) **and** `bottom` windows (always the lower group, like Rider). Right stripe: `right` windows (top | bottom).
* Placement ids: `left-top`, `left-bottom`, `right-top`, `right-bottom`, `bottom`. Dropping a `left` window into the left stripe's lower group keeps anchor `left`; any other window dropped there becomes `bottom`.
* Moving an *open* window to another anchor closes it on the old side and opens it on the new one.

## Persistence (`kv` key `layout`)
```jsonc
{ "sizes": {...}, "active": {...},
  "stripeConfig": { "<id>": { "visible": true, "anchor": "bottom", "group": "bottom", "order": 20 } },
  "sidebar": { "version": 1 } }
```
Only windows the user touched (or that were migrated) have entries; others use descriptor defaults, so new windows follow the defaults rule. Moves renumber the destination slot (`order = i*10`) and make its members explicit. Malformed entries are dropped (`sanitizeConfig`). The old `stripeOrder` field is read once by the migration and no longer written.

## Migration (one function: `migrateSidebar`)
* No saved layout (fresh install) → defaults, no dialog.
* Saved layout with `sidebar.version ≥ 1` → as saved.
* Saved layout without it (every pre-Agent-31 user) → **every currently registered window stays visible**, legacy `stripeOrder` becomes explicit `order`, `sidebar.pending = true` → `SidebarHost` shows “Customize your sidebar” after boot (Keep current preselected; presets and a checklist). *Keep Current*, Esc and the window close never remove an icon. Apply writes the checklist. Either way the version becomes 1. Until the user answers, `version` stays 0 in the file and the dialog returns next start.
* Action “Sidebar: Show ‘Customize your sidebar’ Dialog” re-opens it for testing.

## Visibility sources (precedence)
1. Workspace override: setting `sidebar.workspaceVisible` (workspace scope, hidden from the form; non-empty list). Edits made in the menu / settings page while an override is active edit the override. “Use app-wide sidebar” (settings page) clears it. `['__none__']` = override that shows nothing.
2. `stripeConfig[id].visible`.
3. Descriptor `defaultVisible`.
Temporary icon: a hidden window that is open (and `sidebar.showTemporaryIcons`) is drawn dimmed with a dotted outline in its slot; closing it removes the icon; “Keep in Sidebar” on its menu makes it permanent. It is derived (no stored state).

## Settings (Appearance & Behavior ▸ Tool Windows)
`sidebar.compact` (28 vs 36 px buttons), `sidebar.spacing` (0/2/6 px), `sidebar.showNumbers`, `sidebar.hoverReveal`, `sidebar.richTooltips`, `sidebar.showTemporaryIcons`, `sidebar.autoPresetByProjectKind` (default off; WPF project ⇒ workspace override = WPF preset, once per workspace), `sidebar.workspaceVisible`. All are declarative `SettingDefinition`s (export/import and search come for free); the page adds the list (checkbox, drag handle, shortcut, category, placement), presets and Reset. The pre-existing `appearance.stripeSize` still controls the stripe *width*; the effective width is `min(--w-stripe, button + 4 px)`.

## Overflow
`ResizeObserver` on the stripe → height → `stripeCapacity(height, button+gap, 48, count)` (pure arithmetic, no item measuring). Items beyond capacity go to the “⋯ N more” button (open windows are never pushed out). The “⋯ All Tool Windows” button is permanent.

## Stripe menu API usage
`showContextMenu(e, () => buildStripeMenu(id), STRIPE_MENU_OPTIONS)`: the builder is re-run after every `keepOpenOnClick` item, in place (scroll position, filter text, highlight kept). Footer items are `sticky: 'bottom'` + `pinned: true` (always visible; not filtered out). Filter field appears when > 12 selectable items.

## Actions
`sidebar.customize`, `sidebar.allToolWindows` (Ctrl+Alt+Shift+W, all three schemes), `sidebar.showAll`, `sidebar.hideAllExceptActive`, `sidebar.reset`, `sidebar.preset.<minimal|dotnet|wpf|debugging|all>`, `sidebar.showMigrationDialog`, `sidebar.runSelfChecks`. Menus: View ▸ Sidebar, View ▸ Tool Windows (check = icon shown in sidebar, last item “Customize Sidebar…”).

## Self-checks
`node scripts/run-ts-check.mjs scripts/agent31-checks.ts` (25 checks: defaults, placement, move/step, legacy migration, sanitize, presets, overflow, capacity, menu filter) or the action “Sidebar: Run Self-Checks”.

## Known limits
* “Dock Unpinned” / “Undock” are listed but disabled (the host only supports Dock Pinned) — same as the island header menu.
* Only one window per anchor is open at a time (unchanged); “Left bottom” is a *stripe* position, not a split panel.
