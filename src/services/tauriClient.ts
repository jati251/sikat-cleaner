import type React from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

/**
 * Checks if the code is executing inside a Tauri webview
 */
export function isTauriEnvironment(): boolean {
  return typeof window !== "undefined" && Boolean("__TAURI_INTERNALS__" in window);
}

/**
 * Safely starts native window dragging on single primary-button mousedown in Tauri.
 */
export function startWindowDragging(e: React.MouseEvent): void {
  if (e.button === 0 && e.detail === 1 && isTauriEnvironment()) {
    void getCurrentWindow().startDragging();
  }
}

/**
 * Typesafe invoke wrapper with graceful fallback for dev/browser preview
 */
export async function safeInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (isTauriEnvironment()) {
    return await invoke<T>(cmd, args);
  }

  // Fallback mocks for browser preview / development when running outside Tauri window
  console.warn(`[Tauri Mock] Command invoked in browser environment: ${cmd}`, args);
  return getMockDataForCommand<T>(cmd, args);
}

/**
 * Reveal any file or directory path in native macOS Finder
 */
export async function revealInFinder(path: string): Promise<void> {
  try {
    await safeInvoke("reveal_in_finder", { path });
  } catch (e) {
    console.error("Failed to reveal in Finder:", e);
  }
}

/**
 * Open macOS System Settings for Full Disk Access
 */
export async function openFullDiskAccessSettings(): Promise<void> {
  try {
    await safeInvoke("open_full_disk_access_settings");
  } catch (e) {
    console.error("Failed to open privacy settings:", e);
  }
}

function getMockDataForCommand<T>(cmd: string, _args?: Record<string, unknown>): T {
  switch (cmd) {
    case "get_memory_stats":
      return {
        total_bytes: 17179869184, // 16 GB
        used_bytes: 10737418240,  // 10 GB
        free_bytes: 2147483648,   // 2 GB
        inactive_bytes: 4294967296, // 4 GB
        percentage_used: 62.5,
        cpu_usage: 18.4,
      } as unknown as T;

    case "get_disk_stats":
      return [
        {
          total_bytes: 500000000000,
          available_bytes: 185000000000,
          used_bytes: 315000000000,
          mount_point: "/",
          name: "Macintosh HD",
        },
      ] as unknown as T;

    case "scan_system_junk":
    case "run_smart_scan":
      return {
        total_items: 8,
        total_bytes: 4820000000,
        categories: {
          "User Application Caches": {
            category: "User Application Caches",
            total_bytes: 2650000000,
            count: 4,
            items: [
              {
                id: "user-cache-chrome",
                title: "Cache: Google Chrome",
                category: "User Application Caches",
                path: "/Users/user/Library/Caches/Google/Chrome",
                size_bytes: 1450000000,
                is_safe_to_delete: true,
                description: "Web assets, media caches, and scripts",
                icon: "app-cache",
              },
              {
                id: "user-cache-spotify",
                title: "Cache: Spotify Music",
                category: "User Application Caches",
                path: "/Users/user/Library/Caches/com.spotify.client",
                size_bytes: 820000000,
                is_safe_to_delete: true,
                description: "Cached offline tracks and album art",
                icon: "app-cache",
              },
              {
                id: "user-cache-slack",
                title: "Cache: Slack",
                category: "User Application Caches",
                path: "/Users/user/Library/Caches/com.tinyspeck.slackmacgap",
                size_bytes: 380000000,
                is_safe_to_delete: true,
                description: "Message media and workspace caches",
                icon: "app-cache",
              },
            ],
          },
          "System Logs": {
            category: "System Logs",
            total_bytes: 750000000,
            count: 2,
            items: [
              {
                id: "user-logs-all",
                title: "User Logs & Diagnostics",
                category: "System Logs",
                path: "/Users/user/Library/Logs",
                size_bytes: 520000000,
                is_safe_to_delete: true,
                description: "Application crash logs and debug traces",
                icon: "logs",
              },
              {
                id: "system-diag-reports",
                title: "Diagnostic Reports & Crash Dumps",
                category: "System Logs",
                path: "/Library/Logs/DiagnosticReports",
                size_bytes: 230000000,
                is_safe_to_delete: true,
                description: "macOS system crash and spin dumps",
                icon: "alert-circle",
              },
            ],
          },
          "Trash Bins": {
            category: "Trash Bins",
            total_bytes: 1420000000,
            count: 1,
            items: [
              {
                id: "macos-trash-bin",
                title: "Trash Bin",
                category: "Trash Bins",
                path: "/Users/user/.Trash",
                size_bytes: 1420000000,
                is_safe_to_delete: true,
                description: "Deleted files currently sitting in macOS Trash",
                icon: "trash-2",
              },
            ],
          },
        },
        items: [
          {
            id: "user-cache-chrome",
            title: "Cache: Google Chrome",
            category: "User Application Caches",
            path: "/Users/user/Library/Caches/Google/Chrome",
            size_bytes: 1450000000,
            is_safe_to_delete: true,
            description: "Web assets, media caches, and scripts",
          },
          {
            id: "user-cache-spotify",
            title: "Cache: Spotify Music",
            category: "User Application Caches",
            path: "/Users/user/Library/Caches/com.spotify.client",
            size_bytes: 820000000,
            is_safe_to_delete: true,
            description: "Cached offline tracks and album art",
          },
          {
            id: "macos-trash-bin",
            title: "Trash Bin",
            category: "Trash Bins",
            path: "/Users/user/.Trash",
            size_bytes: 1420000000,
            is_safe_to_delete: true,
            description: "Deleted files in macOS Trash",
          },
        ],
      } as unknown as T;

    case "scan_developer_junk":
      return {
        total_items: 5,
        total_bytes: 12400000000,
        categories: {
          "Xcode Junk": {
            category: "Xcode Junk",
            total_bytes: 7800000000,
            count: 2,
            items: [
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
                id: "xcode-device-support",
                title: "iOS Device Support Symbols",
                category: "Xcode Junk",
                path: "/Users/user/Library/Developer/Xcode/iOS DeviceSupport",
                size_bytes: 2600000000,
                is_safe_to_delete: true,
                description: "Physical iOS device debug symbols",
              },
            ],
          },
          "Package Managers": {
            category: "Package Managers",
            total_bytes: 4600000000,
            count: 3,
            items: [
              {
                id: "homebrew-cache",
                title: "Homebrew Download Cache",
                category: "Package Managers",
                path: "/Users/user/Library/Caches/Homebrew",
                size_bytes: 2100000000,
                is_safe_to_delete: true,
                description: "Cached bottle downloads",
              },
              {
                id: "npm-cacache",
                title: "NPM Global Cache",
                category: "Package Managers",
                path: "/Users/user/.npm/_cacache",
                size_bytes: 1400000000,
                is_safe_to_delete: true,
                description: "Locally cached npm package tarballs",
              },
              {
                id: "cargo-registry-cache",
                title: "Rust Cargo Crates Cache",
                category: "Package Managers",
                path: "/Users/user/.cargo/registry/cache",
                size_bytes: 1100000000,
                is_safe_to_delete: true,
                description: "Cached .crate archives",
              },
            ],
          },
        },
        items: [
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
            id: "xcode-device-support",
            title: "iOS Device Support Symbols",
            category: "Xcode Junk",
            path: "/Users/user/Library/Developer/Xcode/iOS DeviceSupport",
            size_bytes: 2600000000,
            is_safe_to_delete: true,
            description: "Physical iOS device debug symbols",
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
          {
            id: "npm-cacache",
            title: "NPM Global Cache",
            category: "Package Managers",
            path: "/Users/user/.npm/_cacache",
            size_bytes: 1400000000,
            is_safe_to_delete: true,
            description: "Locally cached npm package tarballs",
          },
          {
            id: "cargo-registry-cache",
            title: "Rust Cargo Crates Cache",
            category: "Package Managers",
            path: "/Users/user/.cargo/registry/cache",
            size_bytes: 1100000000,
            is_safe_to_delete: true,
            description: "Cached .crate archives",
          },
        ],
      } as unknown as T;

    case "scan_applications":
      return [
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
      ] as unknown as T;

    case "scan_startup_items":
      return [
        {
          id: "startup-google-keystone",
          name: "Google Keystone",
          path: "/Users/user/Library/LaunchAgents/com.google.keystone.agent.plist",
          label: "com.google.keystone.agent",
          scope: "User",
          is_enabled: true,
          program_path: "/Library/Google/GoogleSoftwareUpdate/GoogleSoftwareUpdate.bundle",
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
          is_enabled: true,
          program_path: "/Applications/zoom.us.app/Contents/Frameworks/ZoomUpdater.app",
          is_orphan: true,
          is_running: false,
          last_exit_status: 78,
        },
      ] as unknown as T;

    case "scan_folder_lens": {
      const targetPath = ((_args?.target_path || _args?.targetPath) as string) || "/Users/user";

      if (targetPath.includes("Downloads")) {
        return {
          current_path: "/Users/user/Downloads",
          current_name: "Downloads",
          parent_path: "/Users/user",
          total_bytes: 18200000000,
          children: [
            {
              id: "file-xcode-dmg",
              name: "Xcode_16_Beta.dmg",
              path: "/Users/user/Downloads/Xcode_16_Beta.dmg",
              is_dir: false,
              size_bytes: 6200000000,
              extension: "dmg",
              file_type: "disk_image",
              last_modified: Date.now() / 1000 - 3600,
            },
            {
              id: "file-docker-dmg",
              name: "Docker.dmg",
              path: "/Users/user/Downloads/Docker.dmg",
              is_dir: false,
              size_bytes: 4100000000,
              extension: "dmg",
              file_type: "disk_image",
              last_modified: Date.now() / 1000 - 12000,
            },
            {
              id: "file-screencast",
              name: "Demo_Recording_4K.mov",
              path: "/Users/user/Downloads/Demo_Recording_4K.mov",
              is_dir: false,
              size_bytes: 3800000000,
              extension: "mov",
              file_type: "video",
              last_modified: Date.now() / 1000 - 86400,
            },
            {
              id: "file-archive-zip",
              name: "Large_Backup_Assets.zip",
              path: "/Users/user/Downloads/Large_Backup_Assets.zip",
              is_dir: false,
              size_bytes: 2500000000,
              extension: "zip",
              file_type: "archive",
              last_modified: Date.now() / 1000 - 180000,
            },
            {
              id: "file-node-pkg",
              name: "node-v22.4.0.pkg",
              path: "/Users/user/Downloads/node-v22.4.0.pkg",
              is_dir: false,
              size_bytes: 1600000000,
              extension: "pkg",
              file_type: "archive",
              last_modified: Date.now() / 1000 - 240000,
            },
          ],
        } as unknown as T;
      }

      if (targetPath.includes("Documents")) {
        return {
          current_path: "/Users/user/Documents",
          current_name: "Documents",
          parent_path: "/Users/user",
          total_bytes: 7400000000,
          children: [
            {
              id: "dir-work-docs",
              name: "Client_Projects",
              path: "/Users/user/Documents/Client_Projects",
              is_dir: true,
              size_bytes: 3900000000,
              item_count: 142,
              file_type: "folder",
              last_modified: Date.now() / 1000 - 7200,
            },
            {
              id: "dir-finances",
              name: "Financial_Reports",
              path: "/Users/user/Documents/Financial_Reports",
              is_dir: true,
              size_bytes: 2100000000,
              item_count: 48,
              file_type: "folder",
              last_modified: Date.now() / 1000 - 86400 * 3,
            },
            {
              id: "file-database-backup",
              name: "database_dump.sql",
              path: "/Users/user/Documents/database_dump.sql",
              is_dir: false,
              size_bytes: 1400000000,
              extension: "sql",
              file_type: "code",
              last_modified: Date.now() / 1000 - 86400 * 10,
            },
          ],
        } as unknown as T;
      }

      if (targetPath.includes("Library")) {
        return {
          current_path: "/Users/user/Library",
          current_name: "Library",
          parent_path: "/Users/user",
          total_bytes: 48500000000,
          children: [
            {
              id: "dir-caches",
              name: "Caches",
              path: "/Users/user/Library/Caches",
              is_dir: true,
              size_bytes: 24200000000,
              item_count: 890,
              file_type: "folder",
              last_modified: Date.now() / 1000 - 300,
            },
            {
              id: "dir-app-support",
              name: "Application Support",
              path: "/Users/user/Library/Application Support",
              is_dir: true,
              size_bytes: 16100000000,
              item_count: 1250,
              file_type: "folder",
              last_modified: Date.now() / 1000 - 1200,
            },
            {
              id: "dir-developer",
              name: "Developer",
              path: "/Users/user/Library/Developer",
              is_dir: true,
              size_bytes: 8200000000,
              item_count: 640,
              file_type: "folder",
              last_modified: Date.now() / 1000 - 600,
            },
          ],
        } as unknown as T;
      }

      if (targetPath.includes("CODE")) {
        return {
          current_path: "/Users/user/CODE",
          current_name: "CODE",
          parent_path: "/Users/user",
          total_bytes: 34700000000,
          children: [
            {
              id: "dir-personal",
              name: "PERSONAL",
              path: "/Users/user/CODE/PERSONAL",
              is_dir: true,
              size_bytes: 18400000000,
              item_count: 320,
              file_type: "folder",
              last_modified: Date.now() / 1000 - 3600,
            },
            {
              id: "dir-work",
              name: "work-projects",
              path: "/Users/user/CODE/work-projects",
              is_dir: true,
              size_bytes: 12100000000,
              item_count: 512,
              file_type: "folder",
              last_modified: Date.now() / 1000 - 7200,
            },
            {
              id: "dir-sandbox",
              name: "node-sandbox",
              path: "/Users/user/CODE/node-sandbox",
              is_dir: true,
              size_bytes: 4200000000,
              item_count: 140,
              file_type: "folder",
              last_modified: Date.now() / 1000 - 86400,
            },
          ],
        } as unknown as T;
      }

      if (targetPath.includes("PERSONAL")) {
        return {
          current_path: "/Users/user/CODE/PERSONAL",
          current_name: "PERSONAL",
          parent_path: "/Users/user/CODE",
          total_bytes: 18400000000,
          children: [
            {
              id: "dir-tauri",
              name: "tauri-projects",
              path: "/Users/user/CODE/PERSONAL/tauri-projects",
              is_dir: true,
              size_bytes: 9800000000,
              item_count: 4,
              file_type: "folder",
              last_modified: Date.now() / 1000 - 1800,
            },
            {
              id: "dir-react",
              name: "react-apps",
              path: "/Users/user/CODE/PERSONAL/react-apps",
              is_dir: true,
              size_bytes: 5200000000,
              item_count: 6,
              file_type: "folder",
              last_modified: Date.now() / 1000 - 9000,
            },
            {
              id: "dir-experiments",
              name: "experiments",
              path: "/Users/user/CODE/PERSONAL/experiments",
              is_dir: true,
              size_bytes: 3400000000,
              item_count: 12,
              file_type: "folder",
              last_modified: Date.now() / 1000 - 20000,
            },
          ],
        } as unknown as T;
      }

      return {
        current_path: "/Users/user",
        current_name: "user",
        parent_path: "/Users",
        total_bytes: 124500000000,
        children: [
          {
            id: "dir-library",
            name: "Library",
            path: "/Users/user/Library",
            is_dir: true,
            size_bytes: 48500000000,
            item_count: 4200,
            file_type: "folder",
            last_modified: Date.now() / 1000 - 100,
          },
          {
            id: "dir-code",
            name: "CODE",
            path: "/Users/user/CODE",
            is_dir: true,
            size_bytes: 34700000000,
            item_count: 972,
            file_type: "folder",
            last_modified: Date.now() / 1000 - 300,
          },
          {
            id: "dir-downloads",
            name: "Downloads",
            path: "/Users/user/Downloads",
            is_dir: true,
            size_bytes: 18200000000,
            item_count: 85,
            file_type: "folder",
            last_modified: Date.now() / 1000 - 1200,
          },
          {
            id: "dir-movies",
            name: "Movies",
            path: "/Users/user/Movies",
            is_dir: true,
            size_bytes: 12600000000,
            item_count: 14,
            file_type: "folder",
            last_modified: Date.now() / 1000 - 36000,
          },
          {
            id: "dir-documents",
            name: "Documents",
            path: "/Users/user/Documents",
            is_dir: true,
            size_bytes: 7400000000,
            item_count: 320,
            file_type: "folder",
            last_modified: Date.now() / 1000 - 4500,
          },
          {
            id: "file-installer-dmg",
            name: "Xcode_16_Beta.dmg",
            path: "/Users/user/Downloads/Xcode_16_Beta.dmg",
            is_dir: false,
            size_bytes: 3100000000,
            extension: "dmg",
            file_type: "disk_image",
            last_modified: Date.now() / 1000 - 86400,
          },
        ],
      } as unknown as T;
    }

    case "clean_items":
      return {
        success: true,
        reclaimed_bytes: 3820000000,
        deleted_count: 5,
        failed_items: [],
      } as unknown as T;

    case "purge_memory":
      return {
        total_bytes: 17179869184,
        used_bytes: 6442450944,
        free_bytes: 7516192768,
        inactive_bytes: 3221225472,
        percentage_used: 37.5,
        cpu_usage: 12.0,
      } as unknown as T;

    case "check_full_disk_access":
      return true as unknown as T;

    case "open_full_disk_access_settings":
      return undefined as unknown as T;

    case "scan_duplicates":
      return {
        total_groups: 1,
        total_duplicate_files: 1,
        total_wasted_bytes: 125000000,
        groups: [
          {
            hash: "mock-sha256-a1b2c3",
            size_bytes: 125000000,
            wasted_bytes: 125000000,
            files: [
              {
                id: "dup-1",
                name: "Presentation_Final.pdf",
                path: "/Users/user/Documents/Presentation_Final.pdf",
                size_bytes: 125000000,
                last_modified: Math.floor(Date.now() / 1000) - 86400 * 5,
                extension: "pdf",
                file_type: "document",
              },
              {
                id: "dup-2",
                name: "Presentation_Final (1).pdf",
                path: "/Users/user/Downloads/Presentation_Final (1).pdf",
                size_bytes: 125000000,
                last_modified: Math.floor(Date.now() / 1000) - 86400,
                extension: "pdf",
                file_type: "document",
              },
            ],
          },
        ],
      } as unknown as T;

    case "scan_privacy_traces":
      return {
        total_items: 2,
        total_bytes: 48500000,
        categories: {
          "Google Chrome": {
            category: "Google Chrome",
            total_bytes: 32000000,
            count: 1,
            items: [],
          },
          Safari: {
            category: "Safari",
            total_bytes: 16500000,
            count: 1,
            items: [],
          },
        },
        items: [
          {
            id: "privacy-chrome-history",
            title: "Chrome Browsing & Download History",
            category: "Google Chrome",
            path: "/Users/user/Library/Application Support/Google/Chrome/Default/History",
            size_bytes: 32000000,
            is_safe_to_delete: true,
            description: "SQLite database of visited URLs and downloaded file records",
          },
          {
            id: "privacy-safari-history",
            title: "Safari Browsing History",
            category: "Safari",
            path: "/Users/user/Library/Safari/History.db",
            size_bytes: 16500000,
            is_safe_to_delete: true,
            description: "Safari visited pages and history database",
          },
        ],
      } as unknown as T;

    case "detect_dev_workspaces":
      return ["/Users/user/CODE"] as unknown as T;

    case "scan_project_artifacts":
      return [
        {
          id: "artifact-mock-target",
          title: "target in my-tauri-app",
          category: "Project Dependencies",
          path: "/Users/user/CODE/my-tauri-app/src-tauri/target",
          size_bytes: 2700000000,
          is_safe_to_delete: true,
          description: "Rust/Maven build output, rebuildable anytime (my-tauri-app)",
          icon: "folder-git",
        },
        {
          id: "artifact-mock-nm",
          title: "node_modules in web-dashboard",
          category: "Project Dependencies",
          path: "/Users/user/CODE/web-dashboard/node_modules",
          size_bytes: 950000000,
          is_safe_to_delete: true,
          description: "Re-installable via npm/pnpm/yarn install (web-dashboard)",
          icon: "folder-git",
        },
      ] as unknown as T;

    case "rebuild_quicklook_cache":
    case "clear_font_caches":
    case "restart_finder":
    case "terminate_process":
      return "Completed successfully" as unknown as T;

    case "reset_app":
      return 320000000 as unknown as T;

    case "scan_orphaned_leftovers":
      return {
        total_items: 2,
        total_bytes: 540000000,
        categories: {
          "Orphaned App Support": {
            category: "Orphaned App Support",
            total_bytes: 410000000,
            count: 1,
            items: [],
          },
          "Orphaned Caches": {
            category: "Orphaned Caches",
            total_bytes: 130000000,
            count: 1,
            items: [],
          },
        },
        items: [
          {
            id: "orphan-old-app",
            title: "com.oldvendor.LegacyApp",
            category: "Orphaned App Support",
            path: "/Users/user/Library/Application Support/com.oldvendor.LegacyApp",
            size_bytes: 410000000,
            is_safe_to_delete: true,
            description: "No matching installed app found for com.oldvendor.LegacyApp",
          },
          {
            id: "orphan-old-cache",
            title: "com.removed.SampleTool",
            category: "Orphaned Caches",
            path: "/Users/user/Library/Caches/com.removed.SampleTool",
            size_bytes: 130000000,
            is_safe_to_delete: true,
            description: "No matching installed app found for com.removed.SampleTool",
          },
        ],
      } as unknown as T;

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
        swap_total_bytes: 2147483648,
        swap_used_bytes: 536870912,
        cpu_brand: "Apple M2 Pro",
        cpu_cores: 10,
        load_avg_1m: 1.84,
        load_avg_5m: 1.62,
        load_avg_15m: 1.49,
        uptime_secs: 184320,
        os_version: "macOS 15.3",
        host_name: "MacBook-Pro.local",
        net_rx_bytes_per_sec: 482000,
        net_tx_bytes_per_sec: 94000,
        top_processes: [
          {
            pid: 1420,
            name: "Google Chrome Helper",
            cpu_usage: 14.2,
            memory_bytes: 1420000000,
            is_protected: false,
          },
          {
            pid: 902,
            name: "WindowServer",
            cpu_usage: 6.1,
            memory_bytes: 780000000,
            is_protected: true,
          },
          {
            pid: 2811,
            name: "Code Helper (Renderer)",
            cpu_usage: 4.8,
            memory_bytes: 690000000,
            is_protected: false,
          },
        ],
        top_apps: [
          {
            app_name: "Google Chrome.app",
            process_count: 8,
            memory_bytes: 1850000000,
            cpu_usage: 16.4,
            primary_pid: 1420,
            is_protected: false,
          },
          {
            app_name: "Visual Studio Code.app",
            process_count: 6,
            memory_bytes: 1120000000,
            cpu_usage: 6.2,
            primary_pid: 2811,
            is_protected: false,
          },
        ],
      } as unknown as T;

    case "scan_brew_services":
      return [
        {
          name: "postgresql@15",
          status: "started",
          user: "user",
          plist_path: "/Users/user/Library/LaunchAgents/sh.brew.postgresql@15.plist",
          is_running: true,
        },
        {
          name: "redis",
          status: "none",
          user: null,
          plist_path: null,
          is_running: false,
        },
      ] as unknown as T;

    case "toggle_brew_service":
      return "Brew service updated" as unknown as T;

    case "scan_background_extensions":
      return [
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
        {
          id: "sysext-proton",
          kind: "network_extension",
          name: "Protonvpn Mac WireGuard-Extension",
          identifier: "ch.protonvpn.mac.WireGuard-Extension",
          path: null,
          status: "activated enabled",
          is_orphan: true,
          can_delete: false,
        },
      ] as unknown as T;

    case "remove_background_extension":
    case "open_system_settings_pane":
      return undefined as unknown as T;

    case "scan_runtime_versions":
      return [
        {
          id: "runtime-nvm-v22.16.0",
          manager: "nvm",
          name: "Node.js v22.16.0",
          path: "/Users/user/.nvm/versions/node/v22.16.0",
          size_bytes: 245000000,
          is_active: true,
        },
        {
          id: "runtime-nvm-v16.20.1",
          manager: "nvm",
          name: "Node.js v16.20.1",
          path: "/Users/user/.nvm/versions/node/v16.20.1",
          size_bytes: 215000000,
          is_active: false,
        },
      ] as unknown as T;

    case "run_bottleneck_audit":
      return {
        health_score: 68,
        issues: [
          {
            id: "visual-effects-default",
            severity: "warning",
            category: "visual",
            title: "macOS Blur & Window Animations Enabled",
            detail: "Transparency blur and animations increase WindowServer GPU & RAM overhead.",
            recommendation: "Enable Lightweight Mode to make UI transitions instant.",
            action_type: "action:lightweight-mode",
          },
        ],
        battery: {
          cycle_count: 420,
          max_capacity_pct: 84,
          condition: "Normal",
          charge_pct: 78,
          power_source: "AC Power",
        },
        power_assertions: [],
        rosetta_apps: [
          {
            name: "VLC",
            path: "/Applications/VLC.app",
            size_bytes: 165000000,
            arch: "x86_64 (Rosetta 2)",
          },
        ],
        tweaks: {
          reduce_motion: false,
          reduce_transparency: false,
          disable_window_animations: false,
          instant_dock: false,
          power_nap_enabled: true,
          low_power_mode_battery: false,
          spotlight_indexing_enabled: true,
        },
        orphan_startup_count: 1,
        crash_loop_count: 1,
        running_brew_services: 1,
      } as unknown as T;

    case "apply_lightweight_tweak":
    case "apply_lightweight_preset":
      return {
        reduce_motion: true,
        reduce_transparency: true,
        disable_window_animations: true,
        instant_dock: true,
        power_nap_enabled: false,
        low_power_mode_battery: false,
        spotlight_indexing_enabled: true,
      } as unknown as T;

    case "analyze_shell_profile":
    case "optimize_shell_profile":
    case "restore_shell_profile":
      return {
        zshrc_path: "/Users/user/.zshrc",
        exists: true,
        startup_ms: cmd === "optimize_shell_profile" ? 140 : 1180,
        bottlenecks:
          cmd === "optimize_shell_profile"
            ? []
            : [
                {
                  id: "eager-nvm",
                  line_number: 117,
                  severity: "high",
                  title: "Eager NVM Initialization (+350–600ms)",
                  detail: "Lazy-loading nvm speeds up every new terminal tab.",
                },
              ],
        duplicate_path_count: cmd === "optimize_shell_profile" ? 0 : 3,
        can_auto_optimize: cmd !== "optimize_shell_profile",
        has_backup: cmd === "optimize_shell_profile",
      } as unknown as T;

    case "scan_system_data_xray":
      return {
        apfs_snapshots: ["com.apple.TimeMachine.2026-12-01-120000.local"],
        swap_vm_bytes: 2147486912,
        var_folders_bytes: 3221225472,
        system_assets_bytes: 13958643712,
        system_logs_bytes: 124780544,
        core_simulator_bytes: 3221225472,
        total_accounted_bytes: 22673362112,
      } as unknown as T;

    case "thin_apfs_snapshots":
    case "rebuild_launch_services":
    case "rebuild_spotlight_index":
    case "restart_core_audio":
    case "restart_bluetooth":
    case "verify_boot_disk":
    case "run_safe_repair_bundle":
      return {
        success: true,
        title: cmd,
        summary: "Repair action completed successfully.",
        details: ["Completed without errors."],
      } as unknown as T;

    case "scan_large_files":
    case "scan_installers_and_archives":
      return [
        {
          id: "large-mock-1",
          name: "Xcode_16_Installer.xip",
          path: "/Users/user/Downloads/Xcode_16_Installer.xip",
          size_bytes: 7400000000,
          extension: "xip",
          last_modified: Math.floor(Date.now() / 1000) - 86400 * 120,
          file_type: "archive",
        },
        {
          id: "large-mock-2",
          name: "DockerDesktop.dmg",
          path: "/Users/user/Downloads/DockerDesktop.dmg",
          size_bytes: 820000000,
          extension: "dmg",
          last_modified: Math.floor(Date.now() / 1000) - 86400 * 45,
          file_type: "disk_image",
        },
        {
          id: "large-mock-3",
          name: "Product_Demo_4K.mov",
          path: "/Users/user/Movies/Product_Demo_4K.mov",
          size_bytes: 2150000000,
          extension: "mov",
          last_modified: Math.floor(Date.now() / 1000) - 86400 * 200,
          file_type: "video",
        },
      ] as unknown as T;

    case "scan_storage_overview":
      return {
        total_scanned_bytes: 112000000000,
        disk_total_bytes: 245107195904,
        disk_used_bytes: 203570446336,
        disk_available_bytes: 41536749568,
        buckets: [
          {
            id: "bucket-code",
            name: "CODE",
            path: "/Users/user/CODE",
            size_bytes: 50000000000,
            category: "projects",
            is_dir: true,
          },
          {
            id: "bucket-library",
            name: "Library",
            path: "/Users/user/Library",
            size_bytes: 24000000000,
            category: "library",
            is_dir: true,
          },
          {
            id: "bucket-apps",
            name: "Applications",
            path: "/Applications",
            size_bytes: 17000000000,
            category: "apps",
            is_dir: true,
          },
          {
            id: "bucket-gemini",
            name: ".gemini",
            path: "/Users/user/.gemini",
            size_bytes: 15000000000,
            category: "dev_hidden",
            is_dir: true,
          },
          {
            id: "bucket-downloads",
            name: "Downloads",
            path: "/Users/user/Downloads",
            size_bytes: 6000000000,
            category: "downloads",
            is_dir: true,
          },
        ],
      } as unknown as T;

    default:
      return {} as T;
  }
}
