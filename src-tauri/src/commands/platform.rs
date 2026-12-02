use crate::commands::run_blocking;
use crate::models::PlatformInfo;
use crate::platform;

#[tauri::command]
pub fn get_platform_info() -> PlatformInfo {
    platform::capabilities::get_platform_info()
}

#[tauri::command]
pub fn reveal_in_file_manager(path: String) -> Result<(), String> {
    platform::system_info::reveal_in_file_manager(&path)
}

#[tauri::command]
pub async fn check_full_disk_access() -> Result<bool, String> {
    run_blocking(platform::system_info::check_full_disk_access).await
}

#[tauri::command]
pub fn open_full_disk_access_settings() -> Result<(), String> {
    platform::system_info::open_full_disk_access_settings()
}

#[tauri::command]
pub fn open_system_settings_pane(pane: String) -> Result<(), String> {
    platform::system_info::open_system_settings_pane(&pane)
}
