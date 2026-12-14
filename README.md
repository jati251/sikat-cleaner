# Sikat Cleaner ⚡️

<div align="center">

![macOS](https://img.shields.io/badge/macOS-12.0%2B-black?style=for-the-badge&logo=apple)
![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011-0078D4?style=for-the-badge&logo=windows)
![Tauri v2](https://img.shields.io/badge/Tauri_v2-Rust-orange?style=for-the-badge&logo=tauri)
![React 19](https://img.shields.io/badge/React_19-TypeScript-blue?style=for-the-badge&logo=react)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-38bdf8?style=for-the-badge&logo=tailwindcss)
![License: MIT](https://img.shields.io/badge/License-MIT-emerald?style=for-the-badge)

<p align="center">
  <strong>Ultra-fast, privacy-first, 100% free native cleaner &amp; optimizer for macOS and Windows.</strong><br />
  Auto-adjusts to your operating system — built with Tauri v2, Rust, and React 19.
</p>

<p align="center">
  <a href="https://releases.cekcok.my.id/cekcok-releases/SikatCleaner-macos-arm64.dmg">
    <img src="https://img.shields.io/badge/macOS_Apple_Silicon-.dmg-emerald?style=for-the-badge&logo=apple" alt="Download macOS Apple Silicon DMG" />
  </a>
  <a href="https://releases.cekcok.my.id/cekcok-releases/SikatCleaner-macos-x64.dmg">
    <img src="https://img.shields.io/badge/macOS_Intel-.dmg-slate?style=for-the-badge&logo=apple" alt="Download macOS Intel DMG" />
  </a>
  <a href="https://releases.cekcok.my.id/cekcok-releases/SikatCleaner-windows-x64-setup.exe">
    <img src="https://img.shields.io/badge/Windows_x64-Setup_.exe-0078D4?style=for-the-badge&logo=windows" alt="Download Windows Installer" />
  </a>
  <a href="https://releases.cekcok.my.id/cekcok-releases/sikat-latest.json">
    <img src="https://img.shields.io/badge/Auto_Update-MinIO_Active-cyan?style=for-the-badge" alt="Auto Updater Manifest" />
  </a>
</p>

</div>

---

## ✨ Platform Auto-Adjustment Matrix

Sikat Cleaner automatically detects the host OS at compile time (Rust `#[cfg(target_os)]` platform modules) and exposes a `PlatformInfo` capability contract to React so UI wording, shortcuts, paths, tweaks, and repair routines adjust seamlessly:

| Feature Area | Universal Core (Both OS) | macOS Engine | Windows Engine |
|---|---|---|---|
| **Smart Care & System Junk** | Parallel Rayon directory sizer, hardlink-aware SHA-256 deduplication, case-insensitive & verbatim-path safety guards | `~/Library/Caches`, `/Library/Caches`, Crash/Diagnostic logs (with admin elevation), macOS Trash, `.dmg`/`.pkg` | `%TEMP%`, `Windows\Temp`, `SoftwareDistribution`, DeliveryOptimization, DirectX/NVIDIA/AMD shaders, native Win32 `SHQueryRecycleBinW`, `.exe`/`.msi` |
| **Dev Artifacts & Runtimes** | Workspace auto-detect (`node_modules`, `target`, `.next`, `dist`, `.venv`, `.gradle`), `nvm`/`fnm`/`rustup`/`sdkman`, `~/.cargo`, `~/.npm`, AI/MCP caches | Xcode `DerivedData`, Simulators, Homebrew, CocoaPods, `~/.zshrc` profiler | NuGet, Winget, Scoop, VS Code/Cursor/JetBrains AppData caches, PowerShell `$PROFILE` profiler |
| **Space Lens & Large Files** | `d3-hierarchy` bubble map (RAF-throttled resize), SHA-256 Duplicates, Large & Old files, Storage Overview | Macintosh HD `/` root, Full Disk Access checker, APFS hardlink dedup, Finder reveal | `C:\` & mounted drives, NTFS reparse-point/junction loop guard, File Explorer `/select,` reveal |
| **App Uninstaller & Orphans** | App catalog, leftover sizing, 1-click Factory Reset, Orphan scanner | `/Applications` `.app` bundles (pure-Rust `plist` parsing + root-owned `.app` elevation), `~/Library` orphans | Registry Uninstall keys (`HKLM`/`HKCU`), UAC-aware `Start-Process` uninstaller (incl. `MsiExec /X`) + `%APPDATA%` / `%LOCALAPPDATA%` cleanup |
| **Startup & Services** | Orphan detection, toggle & delete controls | `LaunchAgents`/`LaunchDaemons` (`gui/<uid>` & `system` domains), `brew services`, CoreAudio HAL / Helpers / Network Extensions | Registry `Run` + `StartupApproved`, Startup folders, developer Windows Services, 3rd-party Scheduled Tasks |
| **Monitor, Optimize & Repair** | Live 2s CPU/RAM/Network telemetry (lock-free sorting, top-K selection), grouped Heavy Consumers, Bottleneck Doctor, data-driven Repair Center & X-Ray | `/usr/sbin/purge`, `dscacheutil`, QuickLook, macOS 14+ FontRegistry fallback, `defaults` Lightweight Mode, Rosetta 2 audit, APFS Snapshots, LaunchServices, Spotlight, CoreAudio, Bluetooth | Native Win32 `K32EmptyWorkingSet`, `ipconfig /flushdns`, Thumbnail/Icon & FontCache, HKCU Lightweight Mode, locale-independent WinSxS `DISM`, Windows Update cache, WSearch, Audiosrv, `bthserv` |
| **Window & Shortcuts** | Midnight Sapphire dark UI | macOS overlay titlebar + native top Menu Bar (`⌘1..0`) | Clean frameless-menu dark window + `Ctrl+1..0`, `Ctrl+R`, `Ctrl+Shift+S` |

---

## 🏗️ Architecture & Folder Structure

```mermaid
graph TD
    UI["Frontend: React 19 + TypeScript + Tailwind v4"]
    PlatformCtx["PlatformContext (usePlatform)"]
    Query["Server State: TanStack Query v5"]
    Zustand["Client State: Zustand"]
    Service["Services: tauri/ + platform/ + updater/"]
    IPC["Tauri v2 IPC (49 Commands)"]

    subgraph RustBackend ["src-tauri/src (Modular Rust Architecture)"]
        Commands["commands/ (Thin async IPC handlers)"]
        Core["core/ (Universal scanners, Rayon, SHA-256, Telemetry)"]
        Platform["platform/ (Compile-time OS Dispatch)"]
        Mac["platform/macos/"]
        Win["platform/windows/"]
        Models["models/ (Domain DTOs)"]
        Menu["menu/ (macOS native menu)"]
    end

    UI --> PlatformCtx
    UI --> Query
    UI --> Zustand
    PlatformCtx --> Service
    Query --> Service
    Service --> IPC
    IPC --> Commands
    Commands --> Core
    Commands --> Platform
    Core --> Platform
    Platform --> Mac
    Platform --> Win
    Commands --> Models
```

```text
sikat-cleaner/
├── .github/workflows/
│   ├── ci.yml                     # Push/PR verification (Frontend + macOS & Windows cargo test)
│   └── release.yml                # 2-stage race-free build matrix (macOS arm64/x64 + Windows x64) -> atomic MinIO + GitHub Release
├── scripts/
│   ├── deploy-minio.mjs           # Cross-platform local MinIO deployer (supports mc & aws CLI)
│   ├── deploy-minio.sh            # Thin bash wrapper -> deploy-minio.mjs
│   └── release/
│       ├── stage-artifacts.mjs    # Normalizes installers, updater archives & .sig per OS
│       └── merge-manifest.mjs     # Merges fragments into sikat-latest.json & latest.json
├── src-tauri/src/
│   ├── lib.rs                     # Slim Tauri bootstrap & command registry
│   ├── menu/                      # Native macOS menu bar (omitted on Windows)
│   ├── models/                    # Domain DTOs (platform, scan, system, storage, apps, optimize)
│   ├── commands/                  # Thin Tauri IPC handlers (platform, system, cleanup, storage, apps, startup, optimize)
│   ├── core/                      # Universal OS-agnostic logic (process, fs_utils, smart_scan, dev_junk, duplicates, large_files, lens, system_monitor)
│   └── platform/
│       ├── mod.rs                 # #[cfg(target_os)] platform dispatcher
│       ├── macos/                 # macOS implementations (capabilities, safety, plist, system_info, system_junk, dev_junk, privacy, apps, startup, optimizer, repair)
│       ├── windows/               # Windows implementations (capabilities, safety, system_info, system_junk, dev_junk, privacy, apps, startup, optimizer, repair)
│       └── fallback/              # Clean compiling fallback for Linux/other targets
└── src/
    ├── app/                       # AppLayout, Sidebar, navigation registry
    ├── context/                   # PlatformContext (auto-adjusts UI from backend PlatformInfo)
    ├── components/                # Reusable UI primitives & ToastContainer
    ├── features/                  # Vertical feature slices (smart-scan, system-junk, developer-junk, duplicates, privacy, space-lens, large-files, app-manager, startup-items, performance, optimize-repair)
    ├── hooks/                     # useAppUpdate, useItemSelection, useKeyboardShortcuts
    ├── services/                  # tauri/ (client + dual-OS mocks), platform/, updater/
    ├── stores/                    # Zustand stores (useAppStore, useToastStore)
    ├── types/                     # Domain TypeScript types (Single Source of Truth)
    └── utils/                     # formatters, path (POSIX & Windows path utilities), cn
```

---

## 🚀 Getting Started

### Prerequisites

- **Both OS**: Node.js `v22+`, `pnpm`, and Rust stable (`rustup`)
- **macOS**: Xcode Command Line Tools (`xcode-select --install`)
- **Windows**: Visual Studio C++ Build Tools (Desktop development with C++) + WebView2 Runtime (pre-installed on Windows 11)

### Local Development

```bash
pnpm install

# Native desktop app with hot reload (macOS or Windows)
pnpm tauri dev

# Web preview with automatic dual-OS mock engine
pnpm dev
```

### Production Build & MinIO Deployment

```bash
# Build installer + updater bundle for current OS
pnpm tauri build

# Build & deploy current OS directly to MinIO (preserves other OS entries in sikat-latest.json)
pnpm deploy:minio
```

### Automated CI/CD Release (GitHub Actions + MinIO)

Push a semver tag (e.g., `git tag v0.3.0 && git push origin v0.3.0`) or trigger **Actions → Release → Run workflow**:

1. **Stage 1 (`build` matrix)** builds **macOS Apple Silicon (`aarch64-apple-darwin`)**, **macOS Intel (`x86_64-apple-darwin`)**, and **Windows x64 (`x86_64-pc-windows-msvc`)** in parallel, runs native `cargo test`, signs updater packages, and stages normalized artifacts + manifest fragments.
2. **Stage 2 (`publish`)** runs once on `ubuntu-latest` after all targets succeed, atomically merges all 5 updater entries (`darwin-aarch64`, `darwin-x86_64`, `windows-x86_64`, `windows-x86_64-nsis`, `windows-x86_64-msi`) into `sikat-latest.json` (MinIO) and `latest.json` (GitHub Release), uploads binaries to MinIO S3, publishes `sikat-latest.json` last with `Cache-Control: no-cache, no-store, must-revalidate`, and creates one unified GitHub Release.

Required repository secrets:
- `TAURI_SIGNING_PRIVATE_KEY` (and optional `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`)
- `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`

---

## 📋 Changelog

See [CHANGELOG.md](CHANGELOG.md) for the full release history and detailed changes.

---

## 📄 License

Licensed under the [MIT License](LICENSE).
