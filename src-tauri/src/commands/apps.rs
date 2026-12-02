use crate::commands::run_blocking;
use crate::models::{AppItem, ScanSummary};
use crate::platform;

#[tauri::command]
pub async fn scan_applications() -> Result<Vec<AppItem>, String> {
    run_blocking(platform::apps::scan_applications).await
}

#[tauri::command]
pub async fn uninstall_app(
    app_path: String,
    leftover_paths: Vec<String>,
    uninstall_command: Option<String>,
) -> Result<(), String> {
    run_blocking(move || {
        platform::apps::uninstall_app(&app_path, &leftover_paths, uninstall_command.as_deref())
    })
    .await?
}

#[tauri::command]
pub async fn reset_app(leftover_paths: Vec<String>) -> Result<u64, String> {
    run_blocking(move || platform::apps::reset_app(&leftover_paths)).await?
}

#[tauri::command]
pub async fn scan_orphaned_leftovers() -> Result<ScanSummary, String> {
    run_blocking(platform::apps::scan_orphaned_leftovers).await
}
