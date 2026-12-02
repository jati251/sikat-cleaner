use crate::commands::run_blocking;
use crate::core::{duplicates, large_files, lens};
use crate::models::{DuplicateScanSummary, LargeFileItem, LensFolderResponse, StorageOverview};

#[tauri::command]
pub async fn scan_duplicates(
    target_dir: Option<String>,
    min_size_mb: Option<u64>,
) -> Result<DuplicateScanSummary, String> {
    run_blocking(move || duplicates::scan_duplicates(target_dir, min_size_mb)).await?
}

#[tauri::command]
pub async fn scan_large_files(
    target_dir: Option<String>,
    min_size_mb: Option<u64>,
    scope: Option<String>,
) -> Result<Vec<LargeFileItem>, String> {
    run_blocking(move || large_files::scan_large_files(target_dir, min_size_mb, scope)).await
}

#[tauri::command]
pub async fn scan_installers_and_archives() -> Result<Vec<LargeFileItem>, String> {
    run_blocking(large_files::scan_installers_and_archives).await
}

#[tauri::command]
pub async fn scan_storage_overview() -> Result<StorageOverview, String> {
    run_blocking(large_files::scan_storage_overview).await
}

#[tauri::command]
pub async fn scan_folder_lens(
    target_path: Option<String>,
    force_refresh: Option<bool>,
) -> Result<LensFolderResponse, String> {
    let refresh = force_refresh.unwrap_or(false);
    run_blocking(move || lens::scan_folder_lens(target_path, refresh)).await?
}
