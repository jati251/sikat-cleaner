use crate::commands::run_blocking;
use crate::core::system_monitor;
use crate::models::{DiskStats, MemoryStats, SystemMonitorSnapshot};
use crate::platform;

#[tauri::command]
pub async fn get_memory_stats() -> Result<MemoryStats, String> {
    run_blocking(system_monitor::get_memory_stats).await
}

#[tauri::command]
pub async fn get_disk_stats() -> Result<Vec<DiskStats>, String> {
    run_blocking(system_monitor::get_disk_stats).await
}

#[tauri::command]
pub async fn get_system_monitor() -> Result<SystemMonitorSnapshot, String> {
    run_blocking(system_monitor::get_system_monitor).await
}

#[tauri::command]
pub async fn terminate_process(pid: u32) -> Result<String, String> {
    run_blocking(move || system_monitor::terminate_process(pid)).await?
}

#[tauri::command]
pub async fn purge_memory() -> Result<MemoryStats, String> {
    run_blocking(platform::system_info::purge_memory).await?
}

#[tauri::command]
pub async fn flush_dns_cache() -> Result<String, String> {
    run_blocking(platform::system_info::flush_dns_cache).await?
}

#[tauri::command]
pub async fn rebuild_preview_cache() -> Result<String, String> {
    run_blocking(platform::system_info::rebuild_preview_cache).await?
}

#[tauri::command]
pub async fn clear_font_caches() -> Result<String, String> {
    run_blocking(platform::system_info::clear_font_caches).await?
}

#[tauri::command]
pub async fn restart_file_manager() -> Result<String, String> {
    run_blocking(platform::system_info::restart_file_manager).await?
}
