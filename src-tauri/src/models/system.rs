use serde::{Deserialize, Serialize};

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
    pub is_primary: bool,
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
