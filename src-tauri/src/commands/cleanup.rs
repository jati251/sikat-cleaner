use crate::commands::run_blocking;
use crate::core::{dev_junk, smart_scan};
use crate::models::{CleanItem, CleanResult, RuntimeVersionItem, ScanSummary};
use crate::platform;

#[tauri::command]
pub async fn run_smart_scan() -> Result<ScanSummary, String> {
    run_blocking(smart_scan::run_smart_scan).await
}

#[tauri::command]
pub async fn clean_items(paths: Vec<String>, use_trash: bool) -> Result<CleanResult, String> {
    run_blocking(move || smart_scan::clean_items(paths, use_trash)).await
}

#[tauri::command]
pub async fn scan_system_junk() -> Result<ScanSummary, String> {
    run_blocking(platform::system_junk::scan_system_junk).await
}

#[tauri::command]
pub async fn scan_developer_junk() -> Result<ScanSummary, String> {
    run_blocking(dev_junk::scan_developer_junk).await
}

#[tauri::command]
pub async fn scan_project_node_modules(root_path: String) -> Result<Vec<CleanItem>, String> {
    run_blocking(move || dev_junk::scan_project_node_modules(&root_path)).await
}

#[tauri::command]
pub async fn scan_project_artifacts(
    root_path: String,
    artifact_names: Vec<String>,
) -> Result<Vec<CleanItem>, String> {
    run_blocking(move || dev_junk::scan_project_artifacts(&root_path, &artifact_names)).await?
}

#[tauri::command]
pub async fn detect_dev_workspaces() -> Result<Vec<String>, String> {
    run_blocking(dev_junk::detect_dev_workspaces).await
}

#[tauri::command]
pub async fn scan_runtime_versions() -> Result<Vec<RuntimeVersionItem>, String> {
    run_blocking(dev_junk::scan_runtime_versions).await
}

#[tauri::command]
pub async fn scan_privacy_traces() -> Result<ScanSummary, String> {
    run_blocking(platform::privacy::scan_privacy_traces).await
}
