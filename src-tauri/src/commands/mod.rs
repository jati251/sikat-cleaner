pub mod apps;
pub mod cleanup;
pub mod optimize;
pub mod platform;
pub mod startup;
pub mod storage;
pub mod system;

pub(crate) async fn run_blocking<T, F>(f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> T + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("Background task failed: {}", e))
}
