import { detectBrowserFallbackPlatform } from "@/services/platform";

/**
 * Dual-OS browser preview mocks so `pnpm dev` renders realistic macOS or Windows
 * telemetry and items depending on the host browser OS.
 */
export function getMockDataForCommand<T>(
  cmd: string,
  args?: Record<string, unknown>
): T {
  const platform = detectBrowserFallbackPlatform();
  const isWin = platform.os === "windows";

  switch (cmd) {
    case "get_platform_info":
      return platform as unknown as T;

    case "get_memory_stats":
    case "purge_memory":
      return {
        total_bytes: 17179869184,
        used_bytes: cmd === "purge_memory" ? 6442450944 : 10737418240,
        free_bytes: cmd === "purge_memory" ? 7516192768 : 2147483648,
        inactive_bytes: 4294967296,
        percentage_used: cmd === "purge_memory" ? 37.5 : 62.5,
        cpu_usage: 18.4,
      } as unknown as T;

    case "get_disk_stats":
      return [
        {
          total_bytes: 500000000000,
          available_bytes: 185000000000,
          used_bytes: 315000000000,
          mount_point: platform.root_path,
          name: platform.root_label,
          is_primary: true,
        },
      ] as unknown as T;

    case "scan_system_junk":
    case "run_smart_scan": {
      const chromePath = isWin
        ? "C:\\Users\\user\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Cache"
        : "/Users/user/Library/Caches/Google/Chrome";
      const tempPath = isWin
        ? "C:\\Users\\user\\AppData\\Local\\Temp"
        : "/Users/user/Library/Logs";
      const trashPath = isWin ? "windows://recycle-bin" : "/Users/user/.Trash";
      const items = [
        {
          id: "browser-cache-chrome",
          title: "Google Chrome Cache",
          category: "Browser Caches",
          path: chromePath,
          size_bytes: 1450000000,
          is_safe_to_delete: true,
          description: "Web assets, media caches, and scripts",
          icon: "globe",
        },
        {
          id: isWin ? "win-user-temp" : "user-logs-all",
          title: isWin ? "User Temporary Files (%TEMP%)" : "User Logs & Diagnostics",
          category: isWin ? "App State & Temp" : "System Logs",
          path: tempPath,
          size_bytes: 620000000,
          is_safe_to_delete: true,
          description: isWin
            ? "Temporary installer extractions and scratch files"
            : "Application crash logs and debug traces",
          icon: "logs",
        },
        {
          id: isWin ? "windows-recycle-bin" : "macos-trash-bin",
          title: platform.trash_name,
          category: "Trash Bins",
          path: trashPath,
          size_bytes: 1420000000,
          is_safe_to_delete: false,
          description: `Deleted files currently sitting in ${platform.os_label} ${platform.trash_name}`,
          icon: "trash-2",
        },
      ];
      return {
        total_items: items.length,
        total_bytes: items.reduce((a, b) => a + b.size_bytes, 0),
        categories: {
          "Browser Caches": {
            category: "Browser Caches",
            total_bytes: 1450000000,
            count: 1,
            items: [items[0]],
          },
          [items[1].category]: {
            category: items[1].category,
            total_bytes: 620000000,
            count: 1,
            items: [items[1]],
          },
          "Trash Bins": {
            category: "Trash Bins",
            total_bytes: 1420000000,
            count: 1,
            items: [items[2]],
          },
        },
        items,
      } as unknown as T;
    }

    case "scan_developer_junk": {
      const items = isWin
        ? [
            {
              id: "npm-local-cache",
              title: "NPM Windows Cache",
              category: "Package Managers",
              path: "C:\\Users\\user\\AppData\\Local\\npm-cache",
              size_bytes: 1400000000,
              is_safe_to_delete: true,
              description: "Locally cached npm package tarballs",
            },
            {
              id: "cargo-registry-cache",
              title: "Rust Cargo Crates Cache",
              category: "Package Managers",
              path: "C:\\Users\\user\\.cargo\\registry\\cache",
              size_bytes: 1100000000,
              is_safe_to_delete: true,
              description: "Cached .crate archives",
            },
          ]
        : [
            {
              id: "xcode-dd-1",
              title: "Xcode DerivedData: MyProject",
              category: "Xcode Junk",
              path: "/Users/user/Library/Developer/Xcode/DerivedData/MyProject",
              size_bytes: 5200000000,
              is_safe_to_delete: true,
              description: "Build indexes, intermediates, and module cache",
            },
            {
              id: "homebrew-cache",
              title: "Homebrew Download Cache",
              category: "Package Managers",
              path: "/Users/user/Library/Caches/Homebrew",
              size_bytes: 2100000000,
              is_safe_to_delete: true,
              description: "Cached bottle downloads",
            },
          ];
      return {
        total_items: items.length,
        total_bytes: items.reduce((a, b) => a + b.size_bytes, 0),
        categories: items.reduce<Record<string, unknown>>((acc, item) => {
          acc[item.category] = {
            category: item.category,
            total_bytes: item.size_bytes,
            count: 1,
            items: [item],
          };
          return acc;
        }, {}),
        items,
      } as unknown as T;
    }

    case "scan_applications":
      return (
        isWin
          ? [
              {
                id: "app-win-slack",
                name: "Slack",
                bundle_id: "Slack Technologies · Slack",
                app_path: "C:\\Users\\user\\AppData\\Local\\slack",
                app_size: 380000000,
                leftovers_size: 920000000,
                total_size: 1300000000,
                leftover_paths: ["C:\\Users\\user\\AppData\\Roaming\\Slack"],
                version: "4.38.125",
                publisher: "Slack Technologies",
                uninstall_command: "Update.exe --uninstall",
              },
              {
                id: "app-win-spotify",
                name: "Spotify",
                bundle_id: "Spotify AB · Spotify",
                app_path: "C:\\Users\\user\\AppData\\Roaming\\Spotify",
                app_size: 290000000,
                leftovers_size: 1650000000,
                total_size: 1940000000,
                leftover_paths: ["C:\\Users\\user\\AppData\\Local\\Spotify"],
                version: "1.2.35",
                publisher: "Spotify AB",
                uninstall_command: "Spotify.exe /uninstall",
              },
            ]
          : [
              {
                id: "app-com.tinyspeck.slackmacgap",
                name: "Slack",
                bundle_id: "com.tinyspeck.slackmacgap",
                app_path: "/Applications/Slack.app",
                app_size: 420000000,
                leftovers_size: 1250000000,
                total_size: 1670000000,
                leftover_paths: [
                  "/Users/user/Library/Application Support/Slack",
                  "/Users/user/Library/Caches/com.tinyspeck.slackmacgap",
                ],
                version: "4.38.125",
              },
              {
                id: "app-com.spotify.client",
                name: "Spotify",
                bundle_id: "com.spotify.client",
                app_path: "/Applications/Spotify.app",
                app_size: 320000000,
                leftovers_size: 2100000000,
                total_size: 2420000000,
                leftover_paths: [
                  "/Users/user/Library/Application Support/Spotify",
                  "/Users/user/Library/Caches/com.spotify.client",
                ],
                version: "1.2.35",
              },
            ]
      ) as unknown as T;

    case "scan_startup_items":
      return (
        isWin
          ? [
              {
                id: "startup-reg-discord",
                name: "Discord",
                path: "reg:HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run::Discord",
                label: "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                scope: "User",
                source_kind: "registry_run",
                is_enabled: true,
                program_path: "C:\\Users\\user\\AppData\\Local\\Discord\\Update.exe",
                is_orphan: false,
                is_running: true,
                last_exit_status: null,
              },
              {
                id: "startup-reg-oldtool",
                name: "LegacyUpdater",
                path: "reg:HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run::LegacyUpdater",
                label: "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                scope: "System",
                source_kind: "registry_run",
                is_enabled: true,
                program_path: "C:\\Program Files\\OldApp\\updater.exe",
                is_orphan: true,
                is_running: false,
                last_exit_status: null,
              },
            ]
          : [
              {
                id: "startup-google-keystone",
                name: "Google Keystone",
                path: "/Users/user/Library/LaunchAgents/com.google.keystone.agent.plist",
                label: "com.google.keystone.agent",
                scope: "User",
                source_kind: "launch_agent",
                is_enabled: true,
                program_path:
                  "/Library/Google/GoogleSoftwareUpdate/GoogleSoftwareUpdate.bundle",
                is_orphan: false,
                is_running: false,
                last_exit_status: 0,
              },
              {
                id: "startup-zoom-orphan",
                name: "Zoom Updater",
                path: "/Library/LaunchAgents/us.zoom.updater.plist",
                label: "us.zoom.updater",
                scope: "System",
                source_kind: "launch_agent",
                is_enabled: true,
                program_path:
                  "/Applications/zoom.us.app/Contents/Frameworks/ZoomUpdater.app",
                is_orphan: true,
                is_running: false,
                last_exit_status: 78,
              },
            ]
      ) as unknown as T;

    case "scan_background_services":
      return (
        isWin
          ? [
              {
                name: "postgresql-x64-16",
                display_name: "PostgreSQL Server 16",
                status: "Running",
                user: "NT AUTHORITY\\NetworkService",
                config_path: "C:\\Program Files\\PostgreSQL\\16\\bin\\pg_ctl.exe",
                is_running: true,
                manager: "windows_service",
              },
              {
                name: "com.docker.service",
                display_name: "Docker Desktop Service",
                status: "Stopped",
                user: "LocalSystem",
                config_path: "C:\\Program Files\\Docker\\Docker\\com.docker.service",
                is_running: false,
                manager: "windows_service",
              },
            ]
          : [
              {
                name: "postgresql@15",
                display_name: "postgresql@15",
                status: "started",
                user: "user",
                config_path:
                  "/Users/user/Library/LaunchAgents/sh.brew.postgresql@15.plist",
                is_running: true,
                manager: "homebrew",
              },
              {
                name: "redis",
                display_name: "redis",
                status: "none",
                user: null,
                config_path: null,
                is_running: false,
                manager: "homebrew",
              },
            ]
      ) as unknown as T;

    case "scan_background_extensions":
      return (
        isWin
          ? [
              {
                id: "task-google-updater",
                kind: "scheduled_task",
                name: "GoogleUpdaterTaskUser",
                identifier: "\\GoogleUpdaterTaskUser",
                path: "task:\\GoogleUpdaterTaskUser",
                status: "Ready",
                is_orphan: false,
                can_delete: true,
              },
            ]
          : [
              {
                id: "hal-steam-mic",
                kind: "audio_driver",
                name: "SteamStreamingMicrophone",
                identifier: "SteamStreamingMicrophone.driver",
                path: "/Library/Audio/Plug-Ins/HAL/SteamStreamingMicrophone.driver",
                status: "Loaded in CoreAudio",
                is_orphan: true,
                can_delete: true,
              },
            ]
      ) as unknown as T;

    case "scan_folder_lens": {
      const targetPath =
        ((args?.target_path || args?.targetPath) as string) || platform.home_dir;
      const sep = platform.path_separator;
      return {
        current_path: targetPath,
        current_name: targetPath.split(/[\\/]/).filter(Boolean).pop() || platform.root_label,
        parent_path: isWin ? "C:\\Users" : "/Users",
        total_bytes: 82500000000,
        children: [
          {
            id: "dir-code",
            name: "CODE",
            path: `${platform.home_dir}${sep}CODE`,
            is_dir: true,
            size_bytes: 38700000000,
            item_count: 972,
            file_type: "folder",
            last_modified: Date.now() / 1000 - 300,
          },
          {
            id: "dir-downloads",
            name: "Downloads",
            path: `${platform.home_dir}${sep}Downloads`,
            is_dir: true,
            size_bytes: 24200000000,
            item_count: 85,
            file_type: "folder",
            last_modified: Date.now() / 1000 - 1200,
          },
          {
            id: "dir-documents",
            name: "Documents",
            path: `${platform.home_dir}${sep}Documents`,
            is_dir: true,
            size_bytes: 19600000000,
            item_count: 320,
            file_type: "folder",
            last_modified: Date.now() / 1000 - 4500,
          },
        ],
      } as unknown as T;
    }

    case "get_system_monitor":
      return {
        memory: {
          total_bytes: 17179869184,
          used_bytes: 10737418240,
          free_bytes: 2147483648,
          inactive_bytes: 4294967296,
          percentage_used: 62.5,
          cpu_usage: 21.4,
        },
        swap_total_bytes: 21474869184,
        swap_used_bytes: 536870912,
        cpu_brand: isWin ? "AMD Ryzen 7 / Intel Core" : "Apple M2 Pro",
        cpu_cores: 10,
        load_avg_1m: 1.84,
        load_avg_5m: 1.62,
        load_avg_15m: 1.49,
        uptime_secs: 184320,
        os_version: isWin ? "Windows 11 Pro" : "macOS 15.3",
        host_name: isWin ? "DESKTOP-WORKSTATION" : "MacBook-Pro.local",
        net_rx_bytes_per_sec: 482000,
        net_tx_bytes_per_sec: 94000,
        top_processes: [
          {
            pid: 1420,
            name: isWin ? "chrome.exe" : "Google Chrome Helper",
            cpu_usage: 14.2,
            memory_bytes: 1420000000,
            is_protected: false,
          },
          {
            pid: 902,
            name: isWin ? "dwm.exe" : "WindowServer",
            cpu_usage: 6.1,
            memory_bytes: 780000000,
            is_protected: true,
          },
        ],
        top_apps: [
          {
            app_name: isWin ? "Google Chrome" : "Google Chrome.app",
            process_count: 8,
            memory_bytes: 1850000000,
            cpu_usage: 16.4,
            primary_pid: 1420,
            is_protected: false,
          },
          {
            app_name: isWin ? "Visual Studio Code" : "Visual Studio Code.app",
            process_count: 6,
            memory_bytes: 1120000000,
            cpu_usage: 6.2,
            primary_pid: 2811,
            is_protected: false,
          },
        ],
      } as unknown as T;

    case "run_bottleneck_audit":
      return {
        health_score: 76,
        issues: [
          {
            id: "visual-effects-default",
            severity: "warning",
            category: "visual",
            title: isWin
              ? "Windows Transparency & Window Animations Enabled"
              : "macOS Blur & Window Animations Enabled",
            detail:
              "Transparency blur and animations increase compositor GPU & RAM overhead.",
            recommendation:
              "Enable Lightweight Mode to make UI transitions instant.",
            action_type: "action:lightweight-mode",
          },
        ],
        battery: {
          cycle_count: 240,
          max_capacity_pct: 88,
          condition: "Normal",
          charge_pct: 82,
          power_source: "AC Power",
        },
        power_assertions: [],
        rosetta_apps: isWin
          ? []
          : [
              {
                name: "VLC",
                path: "/Applications/VLC.app",
                size_bytes: 165000000,
                arch: "x86_64 (Rosetta 2)",
              },
            ],
        tweaks: {
          preset_active: false,
          partial_notice: null,
          items: [
            {
              id: "reduce_transparency",
              label: isWin
                ? "Disable Transparency Effects (Mica / Acrylic)"
                : "Reduce Transparency",
              description: "Cuts desktop compositor GPU & RAM overhead.",
              enabled: false,
              requires_admin: false,
              included_in_preset: true,
            },
            {
              id: "disable_window_animations",
              label: "Disable Window Animations",
              description: "Makes windows open and resize instantaneously.",
              enabled: false,
              requires_admin: false,
              included_in_preset: true,
            },
          ],
        },
        orphan_startup_count: 1,
        crash_loop_count: 0,
        running_services_count: 1,
      } as unknown as T;

    case "apply_lightweight_tweak":
    case "apply_lightweight_preset":
      return {
        preset_active: true,
        partial_notice: null,
        items: [
          {
            id: "reduce_transparency",
            label: isWin
              ? "Disable Transparency Effects (Mica / Acrylic)"
              : "Reduce Transparency",
            description: "Cuts desktop compositor GPU & RAM overhead.",
            enabled: true,
            requires_admin: false,
            included_in_preset: true,
          },
          {
            id: "disable_window_animations",
            label: "Disable Window Animations",
            description: "Makes windows open and resize instantaneously.",
            enabled: true,
            requires_admin: false,
            included_in_preset: true,
          },
        ],
      } as unknown as T;

    case "get_repair_tasks":
      return (
        isWin
          ? [
              {
                id: "clean_windows_update_cache",
                title: "Reset Windows Update Cache",
                description:
                  "Stops wuauserv & BITS, clears SoftwareDistribution\\Download, and restarts Windows Update.",
                action_label: "Reset Update",
                requires_admin: true,
                icon: "layers",
                color: "cyan",
                progress_stage: "Resetting Windows Update download cache…",
              },
              {
                id: "rebuild_icon_cache",
                title: "Rebuild Icon & Thumbnail Cache",
                description:
                  "Fixes blank file thumbnails and broken Explorer icons.",
                action_label: "Rebuild",
                requires_admin: false,
                icon: "link-2",
                color: "purple",
                progress_stage: "Clearing Explorer thumbnail caches…",
              },
              {
                id: "verify_boot_disk",
                title: "Check Windows Component Store Health",
                description: "Non-destructive DISM /CheckHealth integrity check.",
                action_label: "Check Health",
                requires_admin: true,
                icon: "hard-drive",
                color: "emerald",
                progress_stage: "Running DISM /CheckHealth…",
              },
            ]
          : [
              {
                id: "thin_apfs_snapshots",
                title: "Thin APFS Local Snapshots",
                description:
                  "Reclaims hidden Time Machine local snapshots inflating macOS System Data.",
                action_label: "Thin Snapshots",
                requires_admin: false,
                icon: "layers",
                color: "cyan",
                progress_stage: "Thinning local APFS snapshots…",
              },
              {
                id: "rebuild_launch_services",
                title: "Rebuild LaunchServices Database",
                description:
                  "Fixes duplicate 'Open With' menu items and stale app icons.",
                action_label: "Rebuild",
                requires_admin: false,
                icon: "link-2",
                color: "purple",
                progress_stage: "Resetting LaunchServices database…",
              },
            ]
      ) as unknown as T;

    case "scan_system_data_xray":
      return (
        isWin
          ? {
              total_accounted_bytes: 18500000000,
              subtitle:
                "Inspect hidden Windows system storage buckets (WinSxS, Updates, Pagefile, Temp).",
              storage_settings_label: "Windows Storage",
              snapshots: {
                title: "Volume Shadow Copies / Restore Points",
                empty_message: "No Volume Shadow Copies reported.",
                action_label: "Clean WinSxS",
                action_id: "dism_component_cleanup",
                items: [],
              },
              buckets: [
                {
                  id: "winsxs",
                  title: "Windows Component Store (WinSxS)",
                  path: "C:\\Windows\\WinSxS",
                  size_bytes: 11200000000,
                  color: "purple",
                  icon: "sparkles",
                  tip: "Use DISM StartComponentCleanup in Repair Center to safely shrink superseded updates.",
                  settings_pane: "storage",
                  settings_label: "Open Storage Sense",
                },
                {
                  id: "pagefile-hiberfil",
                  title: "Virtual Memory Pagefile & Hibernation",
                  path: "C:\\{pagefile.sys, hiberfil.sys}",
                  size_bytes: 7300000000,
                  color: "amber",
                  icon: "cpu",
                  tip: "Reserved by Windows for virtual memory paging and Fast Startup.",
                },
              ],
            }
          : {
              total_accounted_bytes: 19400000000,
              subtitle:
                "See what hides inside macOS \"System Data\" and how to safely shrink it.",
              storage_settings_label: "macOS Storage",
              snapshots: {
                title: "APFS Local Time Machine Snapshots",
                empty_message: "No local APFS snapshots found.",
                action_label: "Thin Snapshots",
                action_id: "thin_apfs_snapshots",
                items: ["com.apple.TimeMachine.2026-12-01-120000.local"],
              },
              buckets: [
                {
                  id: "assets-v2",
                  title: "Apple Intelligence, Siri & Wallpaper Assets",
                  path: "/System/Library/AssetsV2",
                  size_bytes: 13958643712,
                  color: "purple",
                  icon: "sparkles",
                  tip: "Disable unused Apple Intelligence models or dynamic wallpapers in System Settings.",
                  settings_pane: "siri",
                  settings_label: "Open Siri & Apple Intelligence",
                },
                {
                  id: "swap-vm",
                  title: "Virtual Memory Swap & Sleep Image",
                  path: "/private/var/vm",
                  size_bytes: 2147486912,
                  color: "amber",
                  icon: "cpu",
                  tip: "Grows when RAM is full. Rebooting resets swapfiles.",
                },
              ],
            }
      ) as unknown as T;

    case "analyze_shell_profile":
    case "optimize_shell_profile":
    case "restore_shell_profile":
      return {
        shell_name: platform.shell_name,
        profile_path: isWin
          ? "C:\\Users\\user\\Documents\\PowerShell\\Microsoft.PowerShell_profile.ps1"
          : "/Users/user/.zshrc",
        exists: true,
        startup_ms: cmd === "optimize_shell_profile" ? 140 : 980,
        bottlenecks:
          cmd === "optimize_shell_profile"
            ? []
            : [
                {
                  id: "eager-init",
                  line_number: 12,
                  severity: "high",
                  title: isWin
                    ? "Eager Conda PowerShell Hook (+400–900ms)"
                    : "Eager NVM Initialization (+350–600ms)",
                  detail:
                    "Deferring heavy runtime initialization speeds up every new terminal tab.",
                },
              ],
        duplicate_path_count: cmd === "optimize_shell_profile" ? 0 : 2,
        can_auto_optimize: cmd !== "optimize_shell_profile",
        has_backup: cmd === "optimize_shell_profile",
      } as unknown as T;

    case "detect_dev_workspaces":
      return [isWin ? "C:\\CODE" : "/Users/user/CODE"] as unknown as T;

    case "scan_project_artifacts":
      return [
        {
          id: "artifact-mock-nm",
          title: "node_modules in web-dashboard",
          category: "Project Dependencies",
          path: isWin
            ? "C:\\CODE\\web-dashboard\\node_modules"
            : "/Users/user/CODE/web-dashboard/node_modules",
          size_bytes: 950000000,
          is_safe_to_delete: true,
          description: "Re-installable via npm/pnpm/yarn install (web-dashboard)",
          icon: "folder-git",
        },
      ] as unknown as T;

    case "scan_runtime_versions":
      return [
        {
          id: "runtime-rustup-stable",
          manager: "rustup",
          name: "Rust stable",
          path: isWin
            ? "C:\\Users\\user\\.rustup\\toolchains\\stable"
            : "/Users/user/.rustup/toolchains/stable",
          size_bytes: 1240000000,
          is_active: true,
        },
      ] as unknown as T;

    case "scan_duplicates":
      return {
        total_groups: 0,
        total_duplicate_files: 0,
        total_wasted_bytes: 0,
        groups: [],
      } as unknown as T;

    case "scan_privacy_traces":
    case "scan_orphaned_leftovers":
      return {
        total_items: 0,
        total_bytes: 0,
        categories: {},
        items: [],
      } as unknown as T;

    case "scan_large_files":
    case "scan_installers_and_archives":
      return [] as unknown as T;

    case "scan_storage_overview":
      return {
        total_scanned_bytes: 82000000000,
        disk_total_bytes: 500000000000,
        disk_used_bytes: 315000000000,
        disk_available_bytes: 185000000000,
        buckets: [
          {
            id: "bucket-code",
            name: "CODE",
            path: isWin ? "C:\\CODE" : "/Users/user/CODE",
            size_bytes: 50000000000,
            category: "projects",
            is_dir: true,
          },
          {
            id: "bucket-downloads",
            name: "Downloads",
            path: `${platform.home_dir}${platform.path_separator}Downloads`,
            size_bytes: 32000000000,
            category: "downloads",
            is_dir: true,
          },
        ],
      } as unknown as T;

    case "clean_items":
      return {
        success: true,
        reclaimed_bytes: 1820000000,
        deleted_count: 3,
        failed_items: [],
      } as unknown as T;

    case "check_full_disk_access":
      return true as unknown as T;

    case "run_repair_task":
    case "run_safe_repair_bundle":
      return {
        success: true,
        title: String(args?.taskId ?? "Safe Optimize & Repair Routine"),
        summary: "Repair action completed successfully.",
        details: ["Completed without errors."],
      } as unknown as T;

    case "reset_app":
      return 320000000 as unknown as T;

    case "flush_dns_cache":
    case "rebuild_preview_cache":
    case "clear_font_caches":
    case "restart_file_manager":
    case "terminate_process":
    case "toggle_background_service":
      return "Completed successfully" as unknown as T;

    default:
      return undefined as unknown as T;
  }
}
