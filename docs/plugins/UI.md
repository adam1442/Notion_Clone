# Plugin Manager UI (Agent 03)

Settings ▸ **Plugins** (`registerSettingsPage({ path: ['Plugins'], showForm: false })`, lazy chunk). Source: `src/features/plugins/`, Markdown renderer: `src/ui/markdown/`.

| File | Role |
|---|---|
| `register.ts` | the only startup code: settings page, 8 actions, status widget (renders `null` unless something needs attention) |
| `actions.tsx` | everything the manager *does* (toggle with optimistic UI + rollback, uninstall, install flow, restart, reveal, safe mode, external links). Never throws; failures become toasts with “Copy diagnostics” |
| `dialogs.tsx` | install review (Tier badge, permissions in plain language, unsigned warning, replaces-version note, README preview, consent + “Allow code plugins” offer), uninstall (+ delete data, dependents), disable-with-dependents, external-link confirm. Built on `features/project/dialogs` (`showDialog`) |
| `query.ts` | query language `free text · "phrases" · @installed @enabled @disabled @builtin @error @update @category:x @publisher:x @sort:name\|recent\|activation`, filters, sorting, group counts, chips |
| `presentation.ts` `features.ts` `diagnostics.ts` | pure helpers: initials tile (≥ 4.5:1 for every hue, tested), badges, permission text, feature list from `manifest.contributes`, path-masked diagnostics |
| `catalog.ts` | `PluginCatalogSource` + `registerCatalogSource()` — the seam for Agent 05 |
| `InstalledTab / PluginRow / PluginDetail` | virtualised 56 px rows (`ui/VirtualList`), memoised, detail pane with Details · Features · Changelog · Runtime · Dependencies |
| `MarketplaceTab.tsx` | Marketplace + Updates tabs (only rendered when a source is registered); infinite scroll + “Load more”, categories, sort, install with progress/cancel, offline/empty/error + Retry |
| `store.ts` | UI state (`usePluginUi`): selection, query, optimistic `pending`, `working`, `updates`, `verifiedPublishers` |
| `dropInstall.ts` | native `.kplugin` drop (called from `platform/tauri/shell.ts`) |

## Hooks for Agent 05 (marketplace)
```ts
import { registerCatalogSource } from '@/features/plugins/catalog';
import { setPluginUpdates, setVerifiedPublishers } from '@/features/plugins/store';
registerCatalogSource({ id, title, search, details, installedUpdates, install });   // Marketplace/Updates tabs appear
setPluginUpdates([{ id, installedVersion, latestVersion }]);                          // “Update” badges, status-bar widget, @update filter
setVerifiedPublishers(['Acme']);                                                      // ✓ next to the publisher
```
`install()` must hand the verified bytes to `host.install(bytes, { source: 'registry', consent })`; the page only observes the host store. Catalog icons must be `data:`/`blob:` URLs (CSP `img-src`).
`showPluginsPage({ id?, detailTab?, query? })` and the actions `plugins.manage` / `plugins.show <id>` deep-link into the page.

## Markdown (`src/ui/markdown`)
`marked` lexer only → React elements. No `innerHTML`. Raw HTML is shown as text. Links: https/http/mailto/anchors (confirm dialog with the full URL, then `system.openExternal`). Images: package-relative → `blob:` URLs (revoked on unmount) or `data:image/png|jpeg|gif|webp` ≤ 1 MiB; no remote images. Input cap 256 KiB (+ notice). `dir="auto"` on every block. The XSS corpus found a real bug: `marked` overflows the stack on `>>>>…` ×5000 → `safeLex()` falls back to a plain paragraph.

## Host additions (small, in Agent 02's code)
`PluginRecord.installedAt / activationMs / activatedBy`; `PluginHost.readAsset(id, path)` (icons, README, changelog, images for every tier; built-ins serve `assets.icon/readme`); facade `inspectPluginPackage`, `pluginErrorCode`, `compareVersions`, `PERMISSIONS`.

## Tests
`src/ui/markdown/__tests__` (policy + 31-case XSS corpus, jsdom), `src/features/plugins/__tests__` (query, presentation, installed list/toggle/rollback/keyboard/virtualisation, page tabs, Marketplace against `fakeSource.ts`, install review dialog, shipped samples).
`node scripts/contrast-audit.mjs` now also checks text on `--selection`/`--hover` (all built-in themes pass).
