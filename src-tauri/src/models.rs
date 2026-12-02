use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CleanItem {
    pub id: String,
    pub title: String,
    pub category: String,
    pub path: String,
    pub size_bytes: u64,
    pub is_safe_to_delete: bool,
    pub description: String,
    pub icon: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CategorySummary {
    pub category: String,
    pub total_bytes: u64,
    pub count: usize,
    pub items: Vec<CleanItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanSummary {
    pub total_items: usize,
    pub total_bytes: u64,
    pub categories: HashMap<String, CategorySummary>,
    pub items: Vec<CleanItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CleanResult {
    pub success: bool,
    pub reclaimed_bytes: u64,
    pub deleted_count: usize,
    pub failed_items: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemoryStats {
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub free_bytes: u64,
    pub inactive_bytes: u64,
    pub percentage_used: f64,
    pub cpu_usage: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiskStats {
    pub total_bytes: u64,
    pub available_bytes: u64,
    pub used_bytes: u64,
    pub mount_point: String,
    pub name: String,
}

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
    pub icon: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StartupItem {
    pub id: String,
    pub name: String,
    pub path: String,
    pub label: String,
    pub scope: String, // "User" or "System"
    pub is_enabled: bool,
    pub program_path: Option<String>,
    pub is_orphan: bool,
    pub is_running: bool,
    pub last_exit_status: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BrewServiceItem {
    pub name: String,
    pub status: String,
    pub user: Option<String>,
    pub plist_path: Option<String>,
    pub is_running: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackgroundExtensionItem {
    pub id: String,
    pub kind: String, // "audio_driver" | "privileged_helper" | "network_extension"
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
    pub manager: String, // "nvm" | "rustup" | "sdkman"
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LargeFileItem {
    pub id: String,
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub extension: String,
    pub last_modified: i64,
    pub file_type: String, // "video", "archive", "document", "disk_image", "audio", "code", "other"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StorageBucket {
    pub id: String,
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub category: String, // "apps" | "projects" | "library" | "downloads" | "media" | "dev_hidden" | "other"
    pub is_dir: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StorageOverview {
    pub total_scanned_bytes: u64,
    pub disk_total_bytes: u64,
    pub disk_used_bytes: u64,
    pub disk_available_bytes: u64,
    pub buckets: Vec<StorageBucket>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LensNode {
    pub id: String,
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub item_count: Option<usize>,
    pub extension: Option<String>,
    pub file_type: String, // "folder", "video", "archive", "document", "disk_image", "audio", "code", "other"
    pub last_modified: i64,
    pub is_protected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LensFolderResponse {
    pub current_path: String,
    pub current_name: String,
    pub parent_path: Option<String>,
    pub total_bytes: u64,
    pub children: Vec<LensNode>,
    pub permission_denied: bool,
    pub error_message: Option<String>,
    pub skipped_count: usize,
    pub disk_total_bytes: Option<u64>,
    pub disk_used_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DuplicateFile {
    pub id: String,
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub last_modified: i64,
    pub extension: String,
    pub file_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DuplicateGroup {
    pub hash: String,
    pub size_bytes: u64,
    pub wasted_bytes: u64,
    pub files: Vec<DuplicateFile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DuplicateScanSummary {
    pub total_groups: usize,
    pub total_duplicate_files: usize,
    pub total_wasted_bytes: u64,
    pub groups: Vec<DuplicateGroup>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProcessInfo {
    pub pid: u32,
    pub name: String,
    pub cpu_usage: f32,
    pub memory_bytes: u64,
    pub is_protected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppResourceUsage {
    pub app_name: String,
    pub process_count: usize,
    pub memory_bytes: u64,
    pub cpu_usage: f32,
    pub primary_pid: u32,
    pub is_protected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemMonitorSnapshot {
    pub memory: MemoryStats,
    pub swap_total_bytes: u64,
    pub swap_used_bytes: u64,
    pub cpu_brand: String,
    pub cpu_cores: usize,
    pub load_avg_1m: f64,
    pub load_avg_5m: f64,
    pub load_avg_15m: f64,
    pub uptime_secs: u64,
    pub os_version: String,
    pub host_name: String,
    pub net_rx_bytes_per_sec: u64,
    pub net_tx_bytes_per_sec: u64,
    pub top_processes: Vec<ProcessInfo>,
    pub top_apps: Vec<AppResourceUsage>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BottleneckIssue {
    pub id: String,
    pub severity: String, // "critical" | "warning" | "info"
    pub category: String, // "storage" | "memory" | "cpu" | "power" | "rosetta" | "startup" | "visual"
    pub title: String,
    pub detail: String,
    pub recommendation: String,
    pub action_type: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatteryHealth {
    pub cycle_count: Option<u32>,
    pub max_capacity_pct: Option<u32>,
    pub condition: String,
    pub charge_pct: Option<u32>,
    pub power_source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PowerAssertionInfo {
    pub pid: u32,
    pub process_name: String,
    pub assertion_type: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RosettaAppInfo {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub arch: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LightweightTweaksState {
    pub reduce_motion: bool,
    pub reduce_transparency: bool,
    pub disable_window_animations: bool,
    pub instant_dock: bool,
    pub power_nap_enabled: bool,
    pub low_power_mode_battery: bool,
    pub spotlight_indexing_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MacOptimizationReport {
    pub health_score: u8,
    pub issues: Vec<BottleneckIssue>,
    pub battery: Option<BatteryHealth>,
    pub power_assertions: Vec<PowerAssertionInfo>,
    pub rosetta_apps: Vec<RosettaAppInfo>,
    pub tweaks: LightweightTweaksState,
    pub orphan_startup_count: usize,
    pub crash_loop_count: usize,
    pub running_brew_services: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShellBottleneck {
    pub id: String,
    pub line_number: Option<usize>,
    pub severity: String, // "high" | "medium" | "low"
    pub title: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShellProfileReport {
    pub zshrc_path: String,
    pub exists: bool,
    pub startup_ms: u64,
    pub bottlenecks: Vec<ShellBottleneck>,
    pub duplicate_path_count: usize,
    pub can_auto_optimize: bool,
    pub has_backup: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemDataXray {
    pub apfs_snapshots: Vec<String>,
    pub swap_vm_bytes: u64,
    pub var_folders_bytes: u64,
    pub system_assets_bytes: u64,
    pub system_logs_bytes: u64,
    pub core_simulator_bytes: u64,
    pub total_accounted_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RepairActionResult {
    pub success: bool,
    pub title: String,
    pub summary: String,
    pub details: Vec<String>,
}
