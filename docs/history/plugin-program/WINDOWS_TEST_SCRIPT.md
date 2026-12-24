# Windows 10 test script — plugin platform release candidate

About 30–40 minutes. Nothing below was tried on Windows by any agent: this is the first real run of the UI.

## Setup

* Download the artifact `KekenikCode-portable-win10-x64` from the **Build Windows portable (x64)** run listed in `HANDOFF.md` (Agent 10) and unzip it to `C:\kk\app`.
  Do not unzip over an existing installation.
* Download the branch as a ZIP (GitHub ▸ branch `feature/plugin-platform` ▸ Code ▸ Download ZIP) and copy `docs\plugins\samples` to `C:\kk\samples`.
* Have the .NET SDK installed and create a smoke project: `dotnet new wpf -n KkSmoke -o C:\kk\KkSmoke` then `dotnet new sln -o C:\kk\KkSmoke` and `dotnet sln C:\kk\KkSmoke add C:\kk\KkSmoke\KkSmoke.csproj`.
* This build does **not** check for application updates by itself. Do **not** use *Check for Updates ▸ install*: an official release has no plugin platform.

**When a step fails**, record the step number and collect: `C:\kk\app\data\logs\kekenik.log`, a screenshot, and — for a plugin —
Settings ▸ Plugins ▸ (plugin) ▸ **Runtime** ▸ Copy diagnostics. Then carry on with the next step.

"Find Action" below is `Ctrl+Shift+A`.

## A. First launch and C# / WPF smoke

| # | Do | Expected |
|---|---|---|
| 1 | Start `KekenikCode.exe` | Window appears; no error notification |
| 2 | Help ▸ About | `Build: feature/plugin-platform @ <sha>`, matching the run you downloaded |
| 3 | Open `C:\kk\KkSmoke` (the solution) and trust the folder | Solution tree loads |
| 4 | Open `MainWindow.xaml.cs`, type `this.` in the constructor | Member completion (after the language server is ready) |
| 5 | Open `MainWindow.xaml`, add `<Button Content="سلام" />` inside the `Grid`, open the XAML preview | Preview renders the button with correct Persian text |
| 6 | Add the comment `// متن فارسی و English` to a `.cs` file and save | Caret movement and selection behave; file reopens unchanged |
| 7 | Build and run (the usual buttons) | App window opens |

## B. Plugins page

| # | Do | Expected |
|---|---|---|
| 8 | Tools ▸ Plugins… | Settings ▸ Plugins with tabs Installed, Marketplace, Updates, Settings |
| 9 | Installed: click several plugins | Each has an icon and a README; no broken images |
| 10 | Search `glsl`, then clear | List filters, then restores |
| 11 | Keyboard only: `Tab` to the tabs, arrows to switch, arrows in the list, `Tab` to Disable, `Space`; `Esc` closes dialogs | Every control reachable with a visible focus ring; focus stays inside dialogs |
| 12 | Switch the theme (light and dark) and look at the page again | All text readable |

## C. Disable and enable built-ins

| # | Do | Expected |
|---|---|---|
| 13 | Disable **Spell Checker**, look at a misspelled word in a comment (`recieve`) | Underline disappears; returns after Enable |
| 14 | Disable **Postfix Templates**; in C# type `flag.if` and press Tab | No postfix expansion; works again after Enable |
| 15 | Open the Local History window, then disable **Local History** | Window closes, its menu entries vanish; Enable brings them back |
| 16 | Disable **Scratch Files** | Its commands disappear from Find Action; return after Enable |
| 17 | Disable **Resource Files (.resx)** | A "reload required" banner; after Reload window the .resx editor is gone. Enable and reload to restore |
| 18 | Click Disable/Enable on one plugin about ten times quickly | Ends in the state of the last click; no duplicate menu entries |
| 19 | Disable one plugin, restart the app | It is still disabled; layout is otherwise unchanged. Re-enable it |

## D. Install from file

| # | Do | Expected |
|---|---|---|
| 20 | Plugins ▸ **Install from file…** ▸ `samples\samples.glsl-syntax-0.1.0.kplugin` | A review dialog, then the plugin is listed |
| 21 | Drag `samples.glsl-extras-1.0.0.kplugin` from Explorer onto the window | Review dialog (the file is not opened as text) |
| 22 | Disable **GLSL Syntax (sample)** | A warning that GLSL Extras depends on it |
| 23 | Uninstall both sample plugins (Extras first) | They leave the list; `data\plugins\installed` no longer has them |

## E. Marketplace, update and rollback

| # | Do | Expected |
|---|---|---|
| 24 | Marketplace tab | Lists **Hello Language (sample)**, possibly marked as offline/bundled data (the official registry exists only after merge) |
| 25 | Install it, then create `a.hello` | Review dialog with version; after install the file is highlighted |
| 26 | Copy `samples\local-registry` to `C:\kk\registry`; there, keep `index.json` as `index.new.json` and rename `index.v1.json` to `index.json`. Plugins ▸ Settings: **Additional plugin registries** = `C:\kk\registry`; reopen Marketplace | **Persian Snippets (sample)** 1.0.0 appears, not marked verified |
| 27 | Search `فارسی`, then `قطعه کد` | Persian Snippets is found by both |
| 28 | Install it and open its details | README renders right-to-left text correctly; in a `.cs` file `salam` is suggested |
| 29 | Replace `C:\kk\registry\index.json` with `index.new.json` (rename it), then Find Action ▸ **Check for Plugin Updates** | An update to 1.1.0 is offered in the Updates tab |
| 30 | Update it | Version is 1.1.0; `salam2` is suggested |
| 31 | Find Action ▸ **Roll Back a Plugin to its Previous Version…** ▸ Persian Snippets | Version is 1.0.0; `salam` is suggested |
| 32 | Disconnect the network, reopen Marketplace | Cached or bundled list with an offline note; no crash. Reconnect |
| 33 | Uninstall Persian Snippets and Hello Language, clear the registry setting | Gone |

## F. GLSL editor (open `C:\kk\samples\shaders` as a folder and trust it)

| # | Do | Expected |
|---|---|---|
| 34 | Open each of `.vert .frag .geom .geo .tesc .tese .comp .com .mesh .rgen .glsl` files | Shader icon, highlighting, stage shown in the status bar; no errors except where listed below |
| 35 | `scene.frag`: type `gl_`, then `sun.`, then `mix(` | Stage-correct built-ins; `Light` members; signature help |
| 36 | Hover `diffuse`; `Ctrl+Q` on `normalize` | Signature with the doc comment; quick documentation |
| 37 | Go to definition on `diffuse`; `Shift+F6` on it and rename to `lambert` | Jumps into `common.glsl`; both files change. Undo |
| 38 | `errors.frag` | Exactly three errors (lines 6, 7, 8); light bulb offers a fix and *Explain* |
| 39 | `messy.frag` ▸ `Ctrl+Alt+L` | Properly indented; a second format changes nothing |
| 40 | In `scene.frag` click the colour square on `vec3(1.0, 0.9, 0.75)` and pick another colour | The numbers update |
| 41 | `scene.vert`: `Alt+O` | Opens `scene.frag` |
| 42 | Change `out vec3 vNormal` to `out vec2 vNormal` in `scene.vert` (and fix the assignment to `.xy`) | A cross-stage mismatch diagnostic. Undo |
| 43 | `vulkan.comp`: check the status bar target | Vulkan (inferred), no errors |
| 44 | Pick **OpenGL** in the status-bar target picker, then **Automatic** | A `push_constant` error appears, then disappears |
| 45 | Add a line `// توضیح فارسی` above `main` in any shader, then rename and hover nearby | Positions stay correct |

## G. Toolchain and live preview

| # | Do | Expected |
|---|---|---|
| 46 | Find Action ▸ **Install Khronos Shader Tools…** (cancel once, then retry) | Progress; Output shows a verified SHA-256; Shader Tools window lists versions |
| 47 | `particles.comp`: add a syntax error and save | `glslang` entry in Problems; fixed on save after correction |
| 48 | `vulkan.comp` ▸ **Compile to SPIR-V**, then **Disassemble SPIR-V** | `.spv` next to the file; readable assembly |
| 49 | Copy `scene.vert` to `C:\kk\samples\shaders\آزمایش ۱\a b.vert` and **Validate Shader File** | Works with Persian characters and spaces |
| 50 | `plasma.frag` ▸ **Open Shader Preview** | Animated plasma; sliders for `speed`, `scale`; colour control for `tint` |
| 51 | Move sliders, pause, resize, take a screenshot, fullscreen and back | All respond |
| 52 | Introduce an error in `plasma.frag` | Error with the right line; last good frame stays. Undo |
| 53 | Add `for(int i=0;i<200000000;i++) color+=1e-9;` inside `mainImage` | Preview pauses with a slow-frame message, or the WebView recovers the context; the app stays usable. **Save your work first.** Undo |
| 54 | Restrict the workspace (Settings ▸ Security ▸ Workspace Trust) and validate | No tool runs; built-in diagnostics still work |
| 55 | Disable **GLSL Shader Tools**, then enable it | Tool windows, markers and status-bar target vanish and return |

## H. Recovery, portability, cleanup

| # | Do | Expected |
|---|---|---|
| 56 | Close the app, create the empty file `data\plugins\SAFE_MODE`, start | Plugins show "Safe mode"; editing C# still works |
| 57 | Delete `SAFE_MODE`, restart | Plugins return to their previous states |
| 58 | Install `samples.glsl-syntax`, close, move `C:\kk\app` to `C:\kk\پوشه منتقل`, start | Plugin still installed; downloaded shader tools still found |
| 59 | Uninstall it; restart | Gone; no errors in the log |
| 60 | Read `data\logs\kekenik.log` for `ERROR` lines | Note any you cannot explain |

## Feedback form

```
Windows version / GPU / display scaling:
Build shown in About:
Steps that failed (number — what happened):
Steps skipped:
Slow or janky moments:
Text that was unreadable or misaligned (theme):
Verdict:  ship / fix first / unsure
```
