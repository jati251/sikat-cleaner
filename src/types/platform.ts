export type PlatformOs = "macos" | "windows" | "linux";

export interface PlatformCapabilities {
  full_disk_access: boolean;
  rosetta_audit: boolean;
  window_overlay_titlebar: boolean;
  uses_si_bytes: boolean;
  brew_services: boolean;
  windows_services: boolean;
  apfs_snapshots: boolean;
  shell_profiler: boolean;
}

export interface PlatformInfo {
  os: PlatformOs;
  arch: string;
  os_label: string;
  device_noun: string;
  file_manager_name: string;
  trash_name: string;
  settings_app_name: string;
  shell_name: string;
  shell_profile_label: string;
  root_path: string;
  root_label: string;
  apps_dir_path: string;
  media_dir_label: string;
  media_dir_path: string;
  path_separator: string;
  home_dir: string;
  installer_extensions: string[];
  installer_label: string;
  workspace_placeholder: string;
  capabilities: PlatformCapabilities;
}
