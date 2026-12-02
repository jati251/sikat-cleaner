use serde::{Deserialize, Serialize};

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
pub struct TweakItem {
    pub id: String,
    pub label: String,
    pub description: String,
    pub enabled: bool,
    pub requires_admin: bool,
    pub included_in_preset: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LightweightTweaksState {
    pub items: Vec<TweakItem>,
    pub preset_active: bool,
    pub partial_notice: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OptimizationReport {
    pub health_score: u8,
    pub issues: Vec<BottleneckIssue>,
    pub battery: Option<BatteryHealth>,
    pub power_assertions: Vec<PowerAssertionInfo>,
    pub rosetta_apps: Vec<RosettaAppInfo>,
    pub tweaks: LightweightTweaksState,
    pub orphan_startup_count: usize,
    pub crash_loop_count: usize,
    pub running_services_count: usize,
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
    pub shell_name: String,
    pub profile_path: String,
    pub exists: bool,
    pub startup_ms: u64,
    pub bottlenecks: Vec<ShellBottleneck>,
    pub duplicate_path_count: usize,
    pub can_auto_optimize: bool,
    pub has_backup: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemDataBucket {
    pub id: String,
    pub title: String,
    pub path: String,
    pub size_bytes: u64,
    pub color: String, // "purple" | "cyan" | "rose" | "amber" | "emerald"
    pub icon: String,  // "sparkles" | "folder-clock" | "smartphone" | "cpu" | "file-text" | "package" | "hard-drive"
    pub tip: String,
    pub settings_pane: Option<String>,
    pub settings_label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemDataSnapshotInfo {
    pub title: String,
    pub empty_message: String,
    pub action_label: Option<String>,
    pub action_id: Option<String>,
    pub items: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemDataXray {
    pub total_accounted_bytes: u64,
    pub subtitle: String,
    pub storage_settings_label: String,
    pub snapshots: Option<SystemDataSnapshotInfo>,
    pub buckets: Vec<SystemDataBucket>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RepairTaskMeta {
    pub id: String,
    pub title: String,
    pub description: String,
    pub action_label: String,
    pub requires_admin: bool,
    pub icon: String,
    pub color: String, // "cyan" | "purple" | "emerald" | "blue" | "amber" | "sky"
    pub progress_stage: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RepairActionResult {
    pub success: bool,
    pub title: String,
    pub summary: String,
    pub details: Vec<String>,
}
