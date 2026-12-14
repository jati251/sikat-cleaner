# Changelog

All notable changes to **Sikat Cleaner** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.3.4] - 2026-12-14

### Performance (Rust Backend)
- **Parallel Rayon Directory Sizing:** Replaced single-threaded `WalkDir` (50k-entry truncated) in `get_path_size` and `/usr/bin/du -sk` subprocesses in `fast_dir_bytes` with a unified, in-process parallel Rayon directory sizer that skips symlinks, NTFS reparse points, and cloud mounts (`CloudStorage`, `Mobile Documents`).
- **Parallel Pre-Delete Sizing:** `clean_items` now measures target sizes in parallel via Rayon before deletion instead of sequentially.
- **Native macOS Plist Parsing:** Replaced `/usr/bin/plutil` subprocess spawning with the pure-Rust `plist` crate across app scanning, startup items, and background extensions.
- **Native Win32 FFI on Windows:**
  - Replaced PowerShell `Add-Type` / `csc.exe` C# compilation in `purge_memory` with direct Win32 `OpenProcess` + `K32EmptyWorkingSet` calls.
  - Replaced PowerShell COM `Shell.Application` in `query_recycle_bin_size` with native Win32 `SHQueryRecycleBinW` (accurate for deleted folders in <1ms).
- **System Monitor Optimizations:** Pre-allocated process vectors, deterministic `primary_pid` selection, released global `Mutex` before sorting, and used `select_nth_unstable_by_key` for top-K process/app selection.
- **Faster SHA-256 Duplicate Scanning:** Removed redundant `BufReader` buffering in `hash_file_full`, added `EINTR` retry handling, and enabled `opt-level = 3` specifically for the `sha2` crate in release builds.
- **Async Platform Commands:** Moved `reveal_in_file_manager`, `open_full_disk_access_settings`, and `open_system_settings_pane` off the IPC/main thread via `spawn_blocking`.

### Safety, Compatibility & Bug Fixes (macOS & Windows)
- **Cross-Platform Safety Hardening:**
  - Fixed case-insensitive APFS path bypass in macOS `is_safe_to_delete` / `should_empty_in_place` and added protection for `/Library/Extensions`, `/Library/Frameworks`, `/Library/SystemExtensions`, `/Library/Apple`, `/Library/Keychains`, `~/Library/Keychains`, and `MobileSync`.
  - Fixed Windows `\\?\` and `\\?\UNC\` verbatim path prefix bypass in `normalize_path`, and added protection for `Boot`, `EFI`, `Windows Defender`, `Users\Public`, `Users\Default`, and Windows swap/hibernation files.
  - Fixed `empty_dir_contents` to fall back to elevated admin privileges when cleaning protected system caches (`/Library/Logs/DiagnosticReports`, `C:\Windows\Temp`, `SoftwareDistribution\Download`, `WER`).
  - Fixed `is_permission_error` to gate Unix `EPERM`/`EACCES` vs Windows `ERROR_ACCESS_DENIED` properly (preventing Unix `EIO` from being misclassified as permission denied).
  - Trimmed paths consistently before validation and deletion; made symlink-ancestor canonicalization and macOS admin allowlist checks fail closed.
- **macOS Fixes:**
  - Enabled admin elevation fallback in `uninstall_app` for root-owned `.pkg`-installed `/Applications/*.app` bundles.
  - Added macOS 14 Sonoma / 15 Sequoia+ fallback for `clear_font_caches` where `/usr/bin/atsutil` was removed.
  - Fixed `launchctl` domain (`gui/<uid>` for `/Library/LaunchAgents`, `system` for `/Library/LaunchDaemons`) and `systemextensionsctl list` column parsing.
  - Fixed Zsh NVM lazy-loader glob/sort behavior (`find ... | sort -V`) in Shell Optimizer.
  - Changed heuristic `scan_orphaned_leftovers` items to `is_safe_to_delete: false` (matching Windows).
- **Windows Fixes:**
  - Fixed `uninstall_app` to launch verified uninstallers via `Start-Process -Wait -PassThru` with proper executable/argument splitting and `MsiExec /I` → `/X` normalization (fixes UAC elevation & `cmd.exe` quoting errors).
  - Fixed `run_admin_command` to enforce native `$LASTEXITCODE == 0` (catching DISM failures), write UTF-8 without BOM, and detect UAC cancellation via Win32 error `1223` on all Windows locales.
  - Fixed `check_dism_health` to rely on exit codes instead of English-only output strings.
  - Fixed `expand_windows_env` infinite-loop guard, PowerShell Run-key parsing crash on quoted arguments, and case-insensitive scheduled task protection (`\Microsoft\Windows\`, `\Microsoft\Office\`).
  - Removed unsafe `Zoom\data` target from Windows System Junk and eliminated `Recent` / `AutomaticDestinations` double-counting in Privacy Guard.
  - Aligned Windows `reveal_in_file_manager` with macOS by selecting folders as well as files via `explorer.exe /select,`, and removed hardcoded `C:\CODE` from storage overview roots.
- **Core Scanner Fixes:**
  - Deduplicated Unix hardlinks by `(dev, ino)` in Duplicate Finder and standardized MiB thresholds.
  - Improved active `fnm` Node detection via `aliases/default` symlink and fixed Rustup toolchain prefix over-matching.

### Frontend State Management, UX & Quality
- **Centralized Cache Invalidation:** Added `invalidateStorageQueries` helper so all cleanup, uninstall, and reset mutations keep cross-view TanStack Query caches synchronized.
- **Smart Scan & Space Lens Fixes:**
  - Immediately pruned cleaned items from the disabled `smart-scan` query cache after cleaning so results never appear stale.
  - Forced backend cache refresh (`forceRefreshRef`) when deleting nodes in Space Lens, and RAF-throttled `SpaceLensBubbleMap` `ResizeObserver` updates.
- **Performance Telemetry Refactor:** Removed `useEffect` state-syncing in `PerformanceView` (eliminating double re-renders every 2s) in favor of an in-query telemetry ring buffer, fixed `adaptiveInterval` stalling on tab visibility changes, and synced `system-monitor` memory data into `memory-stats`.
- **Cleaner UI & Accessibility:**
  - Upgraded `useItemSelection` to O(1) `Set<string>` state without render-time ref mutations.
  - Fixed `Modal` firing `onClose()` twice on Escape, fixed `<h1>` → `<h2>` heading hierarchy in modals, and guarded `LoadingState` stage indexing.
  - Added permanent-deletion confirmation modal and indeterminate Select All state to `InstallersSweeperPanel`.
  - Prevented background refetches from wiping out active lists in System Junk, Privacy, Duplicates, App Manager, and Startup Items; derived `effectiveCategory` during render so cleaning a category never strands the filter.
  - Fixed `UpdaterModal` stale download error/restart state on close/recheck, fixed `menu:run-smart-scan` navigation, fixed Windows sort label in Startup Items, and removed unused dead exports.

---

## [0.3.3] - 2026-12-13

- Audit fixes, dependency updates, and codebase simplifications across frontend and Rust backend.

## [0.3.2] - 2026-12-09

- Lightweight frontend bundle optimization, parallel Rust scans, security hardening, and cross-platform bug fixes.

## [0.3.1] - 2026-12-03

- New geometric brand logo, refreshed app icons, and electric cyan accent theme.

## [0.3.0] - 2026-12-02

- Full cross-platform macOS & Windows native engine architecture with compile-time `#[cfg(target_os)]` dispatch and unified CI/CD release pipeline.
