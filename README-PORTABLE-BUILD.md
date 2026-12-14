# CSharp GPU paint Academy — Windows portable build

This project is configured for Tauri 2 and Windows x64 (`x86_64-pc-windows-msvc`). The runtime lesson content, bundled fonts/figures, and `course-code/` source projects are local; no CDN assets are used. A user's click on a cited external source opens their default browser, but the app itself does not need network access.

## Build with GitHub Actions (Linux/macOS users)

1. Create a new private or public GitHub repository.
2. Extract the prepared project ZIP and copy its contents (including the hidden `.github` folder) into the repository. Keep `package-lock.json` and `src-tauri/Cargo.lock`.
3. Commit and push to the default branch.
4. In GitHub, open **Actions** and enable workflows if prompted.
5. Choose **Build Windows portable app** → **Run workflow** (or push a `v1.0.0`-style tag).
6. Wait for the `build-windows-x64` job to finish, then open the completed run and download the artifact named `CSharp-GPU-paint-Academy-v1.0.0-win64-portable`.
7. Extract the artifact ZIP, then run `CSharp GPU paint Academy-v1.0.0-win64-portable.exe`.

The workflow runs `npm ci` and `npx tauri build --no-bundle --target x86_64-pc-windows-msvc`, then uploads the executable, its ZIP/README, and SHA-256 checksums. No installer is produced.

## Local build on Windows

Install Node.js 20, Rust stable with the MSVC toolchain, and the Visual Studio C++ Build Tools. Then, from this directory:

```powershell
npm ci
npx tauri build --no-bundle --target x86_64-pc-windows-msvc
```

The executable is written under `src-tauri/target/x86_64-pc-windows-msvc/release/`.

## Runtime

If the app does not start, install the Evergreen WebView2 Runtime from Microsoft. The app does not install WebView2 itself. It is portable: no installer, administrator rights, or registry writes are needed. To remove it, delete the downloaded EXE or the folder containing it.
