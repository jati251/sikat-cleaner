use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppItem {
    pub id: String,
    pub name: String,
    pub bundle_id: String,
    pub app_path: String,
    pub app_size: u64,
    pub leftovers_size: u64,
    pub total_size: u64,
    pub leftover_paths: Vec<String>,
    pub version: String,
    pub publisher: Option<String>,
    pub uninstall_command: Option<String>,
    pub icon: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StartupItem {
    pub id: String,
    pub name: String,
    pub path: String,
    pub label: String,
    pub scope: String,       // "User" | "System"
    pub source_kind: String, // "launch_agent" | "launch_daemon" | "registry_run" | "startup_folder"
    pub is_enabled: bool,
    pub program_path: Option<String>,
    pub is_orphan: bool,
    pub is_running: bool,
    pub last_exit_status: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackgroundServiceItem {
    pub name: String,
    pub display_name: String,
    pub status: String,
    pub user: Option<String>,
    pub config_path: Option<String>,
    pub is_running: bool,
    pub manager: String, // "homebrew" | "windows_service"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackgroundExtensionItem {
    pub id: String,
    pub kind: String, // "audio_driver" | "privileged_helper" | "network_extension" | "scheduled_task"
    pub name: String,
    pub identifier: String,
    pub path: Option<String>,
    pub status: String,
    pub is_orphan: bool,
    pub can_delete: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RuntimeVersionItem {
    pub id: String,
    pub manager: String, // "nvm" | "fnm" | "volta" | "rustup" | "sdkman"
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub is_active: bool,
}
