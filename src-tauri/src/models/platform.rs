use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformCapabilities {
    pub full_disk_access: bool,
    pub rosetta_audit: bool,
    pub window_overlay_titlebar: bool,
    pub uses_si_bytes: bool,
    pub brew_services: bool,
    pub windows_services: bool,
    pub apfs_snapshots: bool,
    pub shell_profiler: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformInfo {
    pub os: String, // "macos" | "windows" | "linux"
    pub arch: String,
    pub os_label: String,
    pub device_noun: String,
    pub file_manager_name: String,
    pub trash_name: String,
    pub settings_app_name: String,
    pub shell_name: String,
    pub shell_profile_label: String,
    pub root_path: String,
    pub root_label: String,
    pub apps_dir_path: String,
    pub media_dir_label: String,
    pub media_dir_path: String,
    pub path_separator: String,
    pub home_dir: String,
    pub installer_extensions: Vec<String>,
    pub installer_label: String,
    pub workspace_placeholder: String,
    pub capabilities: PlatformCapabilities,
}
