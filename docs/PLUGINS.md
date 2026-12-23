# Plugin architecture

## Overview

The plugin host is additive: existing IDE features remain built-in and are not migrated. Plugins use API version 1 and own their Monaco providers through disposable subscriptions.

There are two plugin classes:

- **Built-in plugins** are trusted modules shipped with the application. The OpenGL Shader Tools plugin is the first example.
- **Installed extensions** are \`.kplugin\` data packages. They are declarative and cannot execute JavaScript.

## Install a package

Open **Settings → Plugins → Install from file…** and choose a \`.kplugin\` file. The package is validated, stored locally, registered and activated. Installed extensions can be disabled, re-enabled or uninstalled from the same page.

Packages are JSON text files with the \`.kplugin\` extension. A minimal example:

\`\`\`json
{
  "format": "kekenik-plugin",
  "formatVersion": 1,
  "manifest": {
    "id": "com.example.toy-language",
    "name": "Toy Language",
    "version": "1.0.0",
    "publisher": "Example Publisher",
    "description": "Syntax and snippets for a small example language.",
    "icon": "puzzle",
    "readme": "A sample data-only language extension."
  },
  "contributes": {
    "languages": [
      {
        "id": "toy",
        "name": "Toy",
        "extensions": [".toy"],
        "aliases": ["Toy Script"],
        "keywords": ["let", "fn", "return"],
        "types": ["Number", "Text", "Boolean"],
        "constants": ["true", "false", "null"],
        "snippets": [
          {
            "prefix": "main",
            "body": "fn main() {\\n  $0\\n}",
            "description": "Create the main function."
          }
        ]
      }
    ]
  }
}
\`\`\`

The package schema is deliberately limited to:
- Language IDs, display names, aliases and new file extensions.
- Keyword, type and constant lists.
- Text snippets with Monaco snippet placeholders.
- A plain-text README.

The host generates a fixed tokenizer and completion provider from these fields. Package-supplied regular expressions, JavaScript, HTML, remote URLs and executable entry points are not supported. File extensions already owned by built-in languages are reserved.

## Package limits and storage

- Maximum package file size: 256 KiB (UTF-8).
- Maximum total installed package data: 1 MiB (UTF-8).
- Up to 8 language contributions per package.
- Up to 16 extensions per language.
- Up to 256 keywords, types or constants per language.
- Up to 64 snippets per language.
- Packages are stored in the local WebView storage for the current app profile.

Package metadata and publisher names are not cryptographically verified in this version. Installing a package should still be treated as trusting its declared language definitions and snippets.

## Security boundary

**Do not load third-party JavaScript modules from a marketplace or archive.** JavaScript modules execute in the IDE WebView and are not a security sandbox. The current \`.kplugin\` format intentionally has no executable code and no permissions beyond the built-in language-provider contribution.

The following are not implemented yet:
- Signed packages and verified publisher identities.
- Marketplace browsing, discovery and ratings.
- Automatic update checks, version migration and rollback.
- Cross-device package synchronization.
- Executable third-party extensions, Worker/iframe isolation and capability brokering.
- Contributions beyond language syntax, completion words and snippets (for example commands, UI panels, themes or project actions).

## Built-in plugin development

Implement \`IdePlugin\` from \`src/plugins/api.ts\`, provide a unique manifest ID and API version 1, register every Monaco provider with \`context.subscriptions.add\`, implement optional cleanup, then register the module in \`src/plugins/register.ts\`.

## Lifecycle

Enabled plugins activate after Monaco is loaded. Disabled IDs are persisted locally. Deactivation disposes registered providers and listeners. Activation failures are isolated and shown in Settings → Plugins. Uninstall removes the package from local storage and unregisters its providers.

## Built-in example

See \`src/plugins/shaders/glsl.ts\` and \`src/plugins/shaders/README.md\`.
