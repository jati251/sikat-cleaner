import type { PlatformInfo } from "@/types";

/**
 * Synchronous OS fallback used before the Rust `get_platform_info` IPC resolves
 * or when previewing the UI in a regular web browser.
 */
export function detectBrowserFallbackPlatform(): PlatformInfo {
  const ua =
    typeof navigator !== "undefined" ? navigator.userAgent.toLowerCase() : "";
  const isWin = ua.includes("windows") || ua.includes("win64") || ua.includes("win32");

  if (isWin) {
    return {
      os: "windows",
      arch: "x86_64",
      os_label: "Windows",
      device_noun: "PC",
      file_manager_name: "File Explorer",
      trash_name: "Recycle Bin",
      settings_app_name: "Windows Settings",
      shell_name: "PowerShell",
      shell_profile_label: "$PROFILE",
      root_path: "C:\\",
      root_label: "Local Disk (C:)",
      apps_dir_path: "C:\\Program Files",
      media_dir_label: "Videos",
      media_dir_path: "~/Videos",
      path_separator: "\\",
      home_dir: "C:\\Users\\user",
      installer_extensions: ["exe", "msi", "msix", "msixbundle", "iso", "cab"],
      installer_label: ".exe/.msi",
      workspace_placeholder: "C:\\CODE or ~/Projects",
      capabilities: {
        full_disk_access: false,
        rosetta_audit: false,
        window_overlay_titlebar: false,
        uses_si_bytes: false,
        brew_services: false,
        windows_services: true,
        apfs_snapshots: false,
        shell_profiler: true,
      },
    };
  }

  return {
    os: "macos",
    arch: "aarch64",
    os_label: "macOS",
    device_noun: "Mac",
    file_manager_name: "Finder",
    trash_name: "Trash",
    settings_app_name: "System Settings",
    shell_name: "Zsh",
    shell_profile_label: "~/.zshrc",
    root_path: "/",
    root_label: "Macintosh HD",
    apps_dir_path: "/Applications",
    media_dir_label: "Movies",
    media_dir_path: "~/Movies",
    path_separator: "/",
    home_dir: "/Users/user",
    installer_extensions: ["dmg", "pkg", "mpkg", "iso", "xip", "img"],
    installer_label: ".dmg/.pkg",
    workspace_placeholder: "~/CODE or ~/Projects",
    capabilities: {
      full_disk_access: true,
      rosetta_audit: true,
      window_overlay_titlebar: true,
      uses_si_bytes: true,
      brew_services: true,
      windows_services: false,
      apfs_snapshots: true,
      shell_profiler: true,
    },
  };
}
