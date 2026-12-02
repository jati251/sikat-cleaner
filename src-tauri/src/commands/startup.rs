use crate::commands::run_blocking;
use crate::models::{BackgroundExtensionItem, BackgroundServiceItem, StartupItem};
use crate::platform;

#[tauri::command]
pub async fn scan_startup_items() -> Result<Vec<StartupItem>, String> {
    run_blocking(platform::startup::scan_startup_items).await
}

#[tauri::command]
pub async fn toggle_startup_item(path: String, enable: bool) -> Result<(), String> {
    run_blocking(move || platform::startup::toggle_startup_item(&path, enable)).await?
}

#[tauri::command]
pub async fn remove_startup_item(path: String) -> Result<(), String> {
    run_blocking(move || platform::startup::remove_startup_item(&path)).await?
}

#[tauri::command]
pub async fn scan_background_services() -> Result<Vec<BackgroundServiceItem>, String> {
    run_blocking(platform::startup::scan_background_services).await
}

#[tauri::command]
pub async fn toggle_background_service(name: String, start: bool) -> Result<String, String> {
    run_blocking(move || platform::startup::toggle_background_service(&name, start)).await?
}

#[tauri::command]
pub async fn scan_background_extensions() -> Result<Vec<BackgroundExtensionItem>, String> {
    run_blocking(platform::startup::scan_background_extensions).await
}

#[tauri::command]
pub async fn remove_background_extension(path: String) -> Result<(), String> {
    run_blocking(move || platform::startup::remove_background_extension(&path)).await?
}
