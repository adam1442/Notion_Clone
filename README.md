<!--
  Kekenik Code
  Project documentation for the repository.
-->

<div align="center">
  <img src="src/assets/brand/app-icon-256.png" alt="Kekenik Code icon" width="112" height="112" />

  <h1>Kekenik Code</h1>

  <p><strong>A Windows-first IDE for .NET, C# and WPF development.</strong></p>

  <p>
    A modern desktop development environment combining a Monaco-powered editor,
    .NET project tooling, language intelligence, terminal workflows and dedicated XAML/WPF tools.
  </p>

  <p>
    <a href="https://github.com/adam1442/Kekenik-Code/actions/workflows/build-windows-portable.yml">
      <img src="https://img.shields.io/github/actions/workflow/status/adam1442/Kekenik-Code/build-windows-portable.yml?branch=main&label=Windows%20portable%20build" alt="Windows portable build" />
    </a>
    <img src="https://img.shields.io/badge/platform-Windows%2010%2F11-0078D4" alt="Windows 10 and 11" />
    <img src="https://img.shields.io/badge/desktop-Tauri%202-24C8DB" alt="Tauri 2" />
    <img src="https://img.shields.io/badge/frontend-React%2019%20%7C%20TypeScript-3178C6" alt="React 19 and TypeScript" />
    <img src="https://img.shields.io/badge/editor-Monaco-0065A9" alt="Monaco Editor" />
    <img src="https://img.shields.io/badge/status-active%20development-orange" alt="Active development" />
  </p>

  <p>
    <a href="#features">Features</a> ·
    <a href="#getting-started">Getting started</a> ·
    <a href="#documentation">Documentation</a> ·
    <a href="#project-status">Project status</a>
  </p>
</div>

---

## Overview

**Kekenik Code** is an actively developed desktop IDE focused on the .NET ecosystem, with particular attention to C#, WPF and XAML workflows. Its interface takes inspiration from modern professional IDEs while the application is built as its own project and architecture.

The goal is to bring everyday .NET development tasks into one cohesive workspace: editing code, exploring solutions, understanding diagnostics, working with packages and Git, using a terminal, and designing or previewing XAML interfaces.

The application is built with a web-based UI hosted in a native Tauri desktop shell. A platform abstraction separates UI and application services from native Windows capabilities, while a browser mode (files and settings only, no processes) is available for UI development.

> **Project status:** Kekenik Code is under active development. Features, workflows and platform support may evolve; consult the documentation and the current source before relying on a feature in production.

## Features

### Code editing and language intelligence

- Monaco Editor with a multi-document editing workflow.
- Rider-style smart typing: call parentheses and `;` on completion, Smart Enter, smart `;`, Complete Statement (Ctrl+Shift+Enter), shared with plugin languages ([docs/SMART_TYPING.md](docs/SMART_TYPING.md)).
- C# language intelligence through the Language Server Protocol architecture and Roslyn-oriented server integration.
- Diagnostics, document and workspace symbols, navigation, references, rename and code actions where supported by the active language server.
- Code completion, semantic highlighting, CodeLens and inlay-hint integration points.
- EditorConfig support, themes, snippets/templates, encoding handling and spelling assistance.

### .NET projects and solution workflows

- Tool windows can be docked or floated into their own native window (header menu → View Mode → Float).
- Each run configuration can choose whether starting it opens the Run window.
- Solution and project discovery for common .NET formats, including `.sln`, `.slnx` and project files such as `.csproj`.
- Project Explorer with project-aware file operations and navigation.
- Project templates, namespace generation and project-property workflows.
- Build, run, test and publish tools.
- NuGet package management and dependency-related tooling.

### WPF and XAML

- XAML editing and language-aware productivity features.
- XAML catalog support for controls, properties and metadata.
- WPF preview workflow backed by a separate .NET preview host.
- XAML code-behind and project-aware tooling.
- Additional XAML productivity features documented in the repository.

### Plugins and shader tools

- Plugin platform with a plugin manager, Marketplace, permissions and an authoring SDK (see [Plugins](#plugins)). The official registry has no published plugins yet.
- Built-in **GLSL Shader Tools** (OpenGL / Vulkan): highlighting, diagnostics and language features, plus SPIR-V tooling and a live fragment preview. The external Khronos tools are downloaded on request; the toolchain and preview still have limited real-hardware testing (see [docs/plugins/glsl](docs/plugins/glsl)).

### Integrated developer tools

- Integrated terminal and process workflows.
- Git tools and editor integration.
- Debugger UI and debugging-related views.
- Problems and diagnostics views.
- Search, bookmarks, history and navigation helpers.
- Decompiler, Entity Framework tools, hot reload and other focused productivity features.

### Profiler (new in 0.2.0)

📘 **[Profiler tutorial website (Persian) — آموزش فارسی پروفایلر](https://adam1442.github.io/Kekenik-Profiler-Tutorial/)**: a complete, illustrated course from beginner to expert ([source](https://github.com/adam1442/Kekenik-Profiler-Tutorial)).

- *Kekenik Profiler* for .NET 6+ and WPF apps: CPU, memory, GC, exceptions and UI freezes, explained in plain language and linked to source lines.
- Heap snapshots with comparison and "why is this alive?". Leak and freeze results are heuristics, marked **Suspected**.
- Release candidate: tested on Linux and CI, **not yet checked by hand on a Windows desktop**. See [known limitations](docs/profiler/KNOWN_LIMITATIONS.md).

Availability and completeness vary by workflow. See the linked technical documents for implementation details and known limitations.

## Screenshots

The repository currently contains the application icon, but no verified screenshots captured from a running desktop build. Rather than presenting mockups as real application screenshots, this section will be updated when actual captures are available.

## Technology stack

| Area | Technology |
| --- | --- |
| Desktop shell | [Tauri 2](https://tauri.app/) |
| Native layer | [Rust](https://www.rust-lang.org/) |
| UI | [React 19](https://react.dev/) |
| Language | [TypeScript](https://www.typescriptlang.org/) |
| Build tooling | [Vite](https://vite.dev/) |
| Code editor | [Monaco Editor](https://microsoft.github.io/monaco-editor/) |
| State management | [Zustand](https://zustand.docs.pmnd.rs/) |
| Terminal | [xterm.js](https://xtermjs.org/) |
| Language protocol types | [LSP types](https://github.com/microsoft/vscode-languageserver-node) |

## Getting started

### Prerequisites

For native Windows desktop development, install:

- Windows 10 or Windows 11.
- Node.js 20 or a compatible supported version.
- Rust stable toolchain.
- Microsoft C++ Build Tools with the MSVC toolchain and Windows SDK.
- WebView2 Runtime.

The first native Rust build downloads and compiles the required crates. It can take noticeably longer than subsequent incremental builds.

### Install dependencies

Clone the repository and install the locked dependencies:

```bash
git clone https://github.com/adam1442/Kekenik-Code.git
cd Kekenik-Code
npm ci
```

### Run the browser development preview

```bash
npm run dev
```

This starts the frontend alone in a browser. Files and settings live in memory / browser storage; anything that needs a program (terminal, build, Git, language server, debugger) requires the desktop app. It is useful for UI work, not a replacement for testing on Windows.

### Run the native desktop application

On Windows, with the prerequisites installed:

```bash
npm run tauri dev
```

### Build the frontend

```bash
npm run build
```

### Build the Windows executable locally

```bash
npm run tauri build -- --no-bundle --target x86_64-pc-windows-msvc
```

For a portable Windows build, the repository also provides a GitHub Actions workflow:

1. Open the [Actions tab](https://github.com/adam1442/Kekenik-Code/actions).
2. Select **Build Windows portable (x64)**.
3. Run the workflow on the desired branch.
4. Download the generated portable artifact from the completed workflow run.

See [docs/BUILD.md](docs/BUILD.md) for the full build process, artifact layout and troubleshooting guidance.

## Architecture

The codebase is organized around a small set of architectural boundaries:

- **UI and feature modules** contain React components and feature-specific presentation.
- **Stores and services** coordinate application state and actions.
- **Platform contract** defines the services consumed by the application.
- **Web platform** provides in-memory files and settings for tests and `npm run dev`; services that need a program report that they are unavailable.
- **Tauri platform** connects the application to native Windows capabilities.
- **Core utilities** provide shared primitives such as disposables, events, cancellation and asynchronous helpers.

Feature modules register their commands, tool windows and status-bar contributions during application bootstrap. Tool windows are loaded lazily, and the UI follows performance rules such as selective store subscriptions and virtualized large lists.

Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/PLATFORM_CONTRACT.md](docs/PLATFORM_CONTRACT.md) before making structural changes.

## Documentation

The repository includes detailed engineering notes and implementation guides:

| Document | Description |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | Application layers, registration model, editor and language-intelligence architecture |
| [Build guide](docs/BUILD.md) | Local development, Windows builds, portable artifacts and troubleshooting |
| [Project system](docs/PROJECT_SYSTEM.md) | Solution/project loading, project model and templates |
| [XAML catalog](docs/XAML_CATALOG.md) | XAML control and metadata catalog |
| [XAML preview](docs/XAML_PREVIEW.md) | WPF/XAML preview workflow |
| [XAML productivity](docs/XAML_PRODUCTIVITY.md) | XAML editing productivity features |
| [Debugger UI](docs/DEBUGGER_UI.md) | Debugger interface and workflows |
| [Editor intelligence plan](docs/EDITOR_INTELLIGENCE_PLAN.md) | Editor language-intelligence design notes |
| [UI guide](docs/UI_GUIDE.md) | Interface tokens, density and component guidelines |
| [Windows test checklist](docs/WINDOWS_TEST_CHECKLIST.md) | Manual Windows verification checklist |
| [Profiler user guide](docs/profiler/USER_GUIDE.md) | New in 0.2.0: finding slow code, freezes and leaks |
| [Profiler troubleshooting](docs/profiler/TROUBLESHOOTING.md) | New in 0.2.0: host, recording and source-link problems |
| [Profiler security](docs/profiler/SECURITY.md) | New in 0.2.0: threat model and privacy |
| [Profiler developing](docs/profiler/DEVELOPING.md) | New in 0.2.0: rules, views, fixtures, budgets |

## Project status

Kekenik Code is a work in progress. The repository contains a substantial set of editor, .NET and WPF-oriented features, but implementation depth and platform behavior are not identical across every area.

Issues, bug reports and focused contributions are welcome. When reporting a problem, include:

- Windows version and system architecture.
- Application version or commit.
- Steps to reproduce the issue.
- Relevant application logs or build output.
- Whether you use a release, a portable build or a development build.

Please avoid including access tokens, credentials, private project files or other sensitive data in issue reports.

## Contributing

Before changing core architecture, read the relevant document under `docs/`. Prefer focused changes that preserve existing platform contracts and established performance rules. Include tests or reproducible verification steps when practical.

For larger changes, open an issue first to discuss scope and compatibility.

## Repository

- **Source:** https://github.com/adam1442/Kekenik-Code
- **Default branch:** `main`
- **Desktop product name:** Kekenik Code


## Plugins

Kekenik Code has a plugin platform with a built-in **Marketplace** (Settings ▸ Plugins): search, install, update and roll back plugins from a static GitHub-hosted registry — safely (SHA-256 + manifest equality checks, permission consent) and offline-tolerantly (cache + bundled snapshot).

* Use: [docs/plugins/UI.md](docs/plugins/UI.md) · write one: [AUTHORING.md](docs/plugins/AUTHORING.md) (`node tools/kplugin/kplugin.mjs init …`) · publish: [PUBLISHING.md](docs/plugins/PUBLISHING.md) · registry format: [REGISTRY.md](docs/plugins/REGISTRY.md) · security: [SECURITY.md](docs/plugins/SECURITY.md) · contributing: [CONTRIBUTING-PLUGINS.md](docs/plugins/CONTRIBUTING-PLUGINS.md).
