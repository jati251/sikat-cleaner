export interface AppItem {
  id: string;
  name: string;
  bundle_id: string;
  app_path: string;
  app_size: number;
  leftovers_size: number;
  total_size: number;
  leftover_paths: string[];
  version: string;
  publisher?: string | null;
  uninstall_command?: string | null;
  icon?: string;
}

export interface StartupItem {
  id: string;
  name: string;
  path: string;
  label: string;
  scope: "User" | "System";
  source_kind:
    | "launch_agent"
    | "launch_daemon"
    | "registry_run"
    | "startup_folder";
  is_enabled: boolean;
  program_path?: string | null;
  is_orphan: boolean;
  is_running: boolean;
  last_exit_status?: number | null;
}

export interface BackgroundServiceItem {
  name: string;
  display_name: string;
  status: string;
  user?: string | null;
  config_path?: string | null;
  is_running: boolean;
  manager: "homebrew" | "windows_service";
}

export interface BackgroundExtensionItem {
  id: string;
  kind:
    | "audio_driver"
    | "privileged_helper"
    | "network_extension"
    | "scheduled_task";
  name: string;
  identifier: string;
  path?: string | null;
  status: string;
  is_orphan: boolean;
  can_delete: boolean;
}

export interface RuntimeVersionItem {
  id: string;
  manager: "nvm" | "fnm" | "volta" | "rustup" | "sdkman";
  name: string;
  path: string;
  size_bytes: number;
  is_active: boolean;
}
