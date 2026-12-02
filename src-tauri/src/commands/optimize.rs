use crate::commands::run_blocking;
use crate::models::{
    LightweightTweaksState, OptimizationReport, RepairActionResult, RepairTaskMeta,
    ShellProfileReport, SystemDataXray,
};
use crate::platform;

#[tauri::command]
pub async fn run_bottleneck_audit() -> Result<OptimizationReport, String> {
    run_blocking(platform::optimizer::run_bottleneck_audit).await
}

#[tauri::command]
pub async fn apply_lightweight_tweak(
    tweak_id: String,
    enable: bool,
) -> Result<LightweightTweaksState, String> {
    run_blocking(move || platform::optimizer::apply_lightweight_tweak(&tweak_id, enable)).await?
}

#[tauri::command]
pub async fn apply_lightweight_preset(enable_all: bool) -> Result<LightweightTweaksState, String> {
    run_blocking(move || platform::optimizer::apply_lightweight_preset(enable_all)).await?
}

#[tauri::command]
pub async fn analyze_shell_profile() -> Result<ShellProfileReport, String> {
    run_blocking(platform::optimizer::analyze_shell_profile).await
}

#[tauri::command]
pub async fn optimize_shell_profile() -> Result<ShellProfileReport, String> {
    run_blocking(platform::optimizer::optimize_shell_profile).await?
}

#[tauri::command]
pub async fn restore_shell_profile() -> Result<ShellProfileReport, String> {
    run_blocking(platform::optimizer::restore_shell_profile).await?
}

#[tauri::command]
pub fn get_repair_tasks() -> Vec<RepairTaskMeta> {
    platform::repair::get_repair_tasks()
}

#[tauri::command]
pub async fn run_repair_task(task_id: String) -> Result<RepairActionResult, String> {
    run_blocking(move || platform::repair::run_repair_task(&task_id)).await?
}

#[tauri::command]
pub async fn scan_system_data_xray() -> Result<SystemDataXray, String> {
    run_blocking(platform::repair::scan_system_data_xray).await
}

#[tauri::command]
pub async fn run_safe_repair_bundle() -> Result<RepairActionResult, String> {
    run_blocking(platform::repair::run_safe_repair_bundle).await
}
