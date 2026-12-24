# `plugin.json` (schema 1)

Validated by `src/plugins/packaging/manifest.ts` + `contributes.ts` (hand-written; every message is `path: reason`). Unknown properties are *warnings*.

| key | rule |
|---|---|
| `schema` | `1` |
| `id` | `publisher.name`, segments `[a-z0-9][a-z0-9-]*`, 3–64 chars, no Windows-reserved segment; `kekenik.` is reserved for built-ins |
| `name` / `displayName` | at least one; display ≤ 48 chars |
| `version` | strict semver |
| `publisher`, `description` (≤ 200), `kind` (`builtin`/`declarative`/`code`) | required |
| `engines` | `{ "kekenik": "<semver range>", "api": 1 }` |
| `icon` | package path, `.png` (square ≥ 128, ≤ 256 KiB) or sanitized `.svg` (≤ 256 KiB) |
| `readme` | package path `.md`, default `README.md`, ≤ 256 KiB |
| optional | `license`, `categories` (Languages, Snippets, Themes, Linters, Formatters, Debuggers, Productivity, Visualization, Other), `keywords` (≤ 10), `repository`/`homepage`/`bugs` (http/https), `changelog`, `main` (**required** for `code`, forbidden otherwise), `activationEvents`, `contributes`, `permissions`, `extensionDependencies` (`{id: range}`), `recommendations {fileExtensions, fileNames}`, `preview`, `capabilities.untrustedWorkspaces`, `needsReload` |

Activation events: `onStartup`, `onLanguage:<id>`, `onFileExtension:.ext`, `onCommand:<id>`, `onWorkspaceContains:<glob>`, `onSetting:<key>`, `*` (warns). Contributed commands activate implicitly.
Permissions: `workspace.read`, `workspace.write`, `process.spawn` (builtin only), `network.registry` (builtin only), `ui.statusBar`, `editor.language`, `editor.commands`. Declarative plugins may only request the last three.

## Contribution points
`languages` · `grammars` (Monarch JSON, regexes guarded) · `languageConfigurations` · `snippets` · `commands` (Tier B must alias a host action via `action`; ids must start with the plugin id) · `keybindings` (`ctrl+shift+k`, chords space-separated) · `configuration` (boolean/number/string/enum/array-of-strings → setting `plugin.<id>.<key>`) · `semanticTokenTypes` / `semanticTokenScopes` (append-only) · `statusBarItems` · `fileIcons`.

Regex rules (grammars, indentation, word pattern, folding markers): ≤ 600 chars, must compile, no back-references, no nested unbounded quantifiers, no quantified alternation whose branches can start with the same character, plus a 25 ms execution budget on pathological inputs. See SECURITY.md for the limits of this.
