pub mod cleaner;
pub mod models;

use models::{
    AppItem, BackgroundExtensionItem, BrewServiceItem, CleanItem, CleanResult, DiskStats,
    DuplicateScanSummary, LargeFileItem, LensFolderResponse, LightweightTweaksState,
    MacOptimizationReport, MemoryStats, RepairActionResult, RuntimeVersionItem, ScanSummary,
    ShellProfileReport, StartupItem, StorageOverview, SystemDataXray, SystemMonitorSnapshot,
};
use tauri::{
    menu::{AboutMetadata, MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder},
    Emitter,
};

async fn run_blocking<T, F>(f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> T + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("Background task failed: {}", e))
}

#[tauri::command]
async fn get_memory_stats() -> Result<MemoryStats, String> {
    run_blocking(cleaner::system_info::get_memory_stats).await
}

#[tauri::command]
async fn get_disk_stats() -> Result<Vec<DiskStats>, String> {
    run_blocking(cleaner::system_info::get_disk_stats).await
}

#[tauri::command]
async fn get_system_monitor() -> Result<SystemMonitorSnapshot, String> {
    run_blocking(cleaner::system_info::get_system_monitor).await
}

#[tauri::command]
async fn terminate_process(pid: u32) -> Result<String, String> {
    run_blocking(move || cleaner::system_info::terminate_process(pid)).await?
}

#[tauri::command]
async fn purge_memory() -> Result<MemoryStats, String> {
    run_blocking(cleaner::system_info::purge_memory).await?
}

#[tauri::command]
async fn flush_dns_cache() -> Result<String, String> {
    run_blocking(cleaner::system_info::flush_dns_cache).await?
}

#[tauri::command]
async fn rebuild_quicklook_cache() -> Result<String, String> {
    run_blocking(cleaner::system_info::rebuild_quicklook_cache).await?
}

#[tauri::command]
async fn clear_font_caches() -> Result<String, String> {
    run_blocking(cleaner::system_info::clear_font_caches).await?
}

#[tauri::command]
async fn restart_finder() -> Result<String, String> {
    run_blocking(cleaner::system_info::restart_finder).await?
}

#[tauri::command]
async fn scan_system_junk() -> Result<ScanSummary, String> {
    run_blocking(cleaner::system_junk::scan_system_junk).await
}

#[tauri::command]
async fn scan_developer_junk() -> Result<ScanSummary, String> {
    run_blocking(cleaner::dev_junk::scan_developer_junk).await
}

#[tauri::command]
async fn scan_project_node_modules(root_path: String) -> Result<Vec<CleanItem>, String> {
    run_blocking(move || cleaner::dev_junk::scan_project_node_modules(&root_path)).await
}

#[tauri::command]
async fn scan_project_artifacts(
    root_path: String,
    artifact_names: Vec<String>,
) -> Result<Vec<CleanItem>, String> {
    run_blocking(move || cleaner::dev_junk::scan_project_artifacts(&root_path, &artifact_names))
        .await?
}

#[tauri::command]
async fn detect_dev_workspaces() -> Result<Vec<String>, String> {
    run_blocking(cleaner::dev_junk::detect_dev_workspaces).await
}

#[tauri::command]
async fn scan_duplicates(
    target_dir: Option<String>,
    min_size_mb: Option<u64>,
) -> Result<DuplicateScanSummary, String> {
    run_blocking(move || cleaner::duplicates::scan_duplicates(target_dir, min_size_mb)).await?
}

#[tauri::command]
async fn scan_privacy_traces() -> Result<ScanSummary, String> {
    run_blocking(cleaner::privacy::scan_privacy_traces).await
}

#[tauri::command]
async fn scan_applications() -> Result<Vec<AppItem>, String> {
    run_blocking(cleaner::apps::scan_applications).await
}

#[tauri::command]
async fn uninstall_app(app_path: String, leftover_paths: Vec<String>) -> Result<(), String> {
    run_blocking(move || cleaner::apps::uninstall_app(&app_path, &leftover_paths)).await?
}

#[tauri::command]
async fn reset_app(leftover_paths: Vec<String>) -> Result<u64, String> {
    run_blocking(move || cleaner::apps::reset_app(&leftover_paths)).await?
}

#[tauri::command]
async fn scan_orphaned_leftovers() -> Result<ScanSummary, String> {
    run_blocking(cleaner::apps::scan_orphaned_leftovers).await
}

#[tauri::command]
async fn scan_large_files(
    target_dir: Option<String>,
    min_size_mb: Option<u64>,
    scope: Option<String>,
) -> Result<Vec<LargeFileItem>, String> {
    run_blocking(move || cleaner::large_files::scan_large_files(target_dir, min_size_mb, scope))
        .await
}

#[tauri::command]
async fn scan_installers_and_archives() -> Result<Vec<LargeFileItem>, String> {
    run_blocking(cleaner::large_files::scan_installers_and_archives).await
}

#[tauri::command]
async fn scan_storage_overview() -> Result<StorageOverview, String> {
    run_blocking(cleaner::large_files::scan_storage_overview).await
}

#[tauri::command]
async fn scan_folder_lens(
    target_path: Option<String>,
    force_refresh: Option<bool>,
) -> Result<LensFolderResponse, String> {
    let refresh = force_refresh.unwrap_or(false);
    run_blocking(move || cleaner::lens::scan_folder_lens(target_path, refresh)).await?
}

#[tauri::command]
async fn scan_startup_items() -> Result<Vec<StartupItem>, String> {
    run_blocking(cleaner::startup::scan_startup_items).await
}

#[tauri::command]
async fn toggle_startup_item(path: String, enable: bool) -> Result<(), String> {
    run_blocking(move || cleaner::startup::toggle_startup_item(&path, enable)).await?
}

#[tauri::command]
async fn remove_startup_item(path: String) -> Result<(), String> {
    run_blocking(move || cleaner::startup::remove_startup_item(&path)).await?
}

#[tauri::command]
async fn scan_brew_services() -> Result<Vec<BrewServiceItem>, String> {
    run_blocking(cleaner::startup::scan_brew_services).await
}

#[tauri::command]
async fn toggle_brew_service(name: String, start: bool) -> Result<String, String> {
    run_blocking(move || cleaner::startup::toggle_brew_service(&name, start)).await?
}

#[tauri::command]
async fn scan_background_extensions() -> Result<Vec<BackgroundExtensionItem>, String> {
    run_blocking(cleaner::startup::scan_background_extensions).await
}

#[tauri::command]
async fn remove_background_extension(path: String) -> Result<(), String> {
    run_blocking(move || cleaner::startup::remove_background_extension(&path)).await?
}

#[tauri::command]
async fn scan_runtime_versions() -> Result<Vec<RuntimeVersionItem>, String> {
    run_blocking(cleaner::dev_junk::scan_runtime_versions).await
}

#[tauri::command]
async fn run_bottleneck_audit() -> Result<MacOptimizationReport, String> {
    run_blocking(cleaner::optimizer::run_bottleneck_audit).await
}

#[tauri::command]
async fn apply_lightweight_tweak(
    tweak_id: String,
    enable: bool,
) -> Result<LightweightTweaksState, String> {
    run_blocking(move || cleaner::optimizer::apply_lightweight_tweak(&tweak_id, enable)).await?
}

#[tauri::command]
async fn apply_lightweight_preset(enable_all: bool) -> Result<LightweightTweaksState, String> {
    run_blocking(move || cleaner::optimizer::apply_lightweight_preset(enable_all)).await?
}

#[tauri::command]
fn open_system_settings_pane(pane: String) -> Result<(), String> {
    cleaner::optimizer::open_system_settings_pane(&pane)
}

#[tauri::command]
async fn analyze_shell_profile() -> Result<ShellProfileReport, String> {
    run_blocking(cleaner::optimizer::analyze_shell_profile).await
}

#[tauri::command]
async fn optimize_shell_profile() -> Result<ShellProfileReport, String> {
    run_blocking(cleaner::optimizer::optimize_shell_profile).await?
}

#[tauri::command]
async fn restore_shell_profile() -> Result<ShellProfileReport, String> {
    run_blocking(cleaner::optimizer::restore_shell_profile).await?
}

#[tauri::command]
async fn scan_system_data_xray() -> Result<SystemDataXray, String> {
    run_blocking(cleaner::repair::scan_system_data_xray).await
}

#[tauri::command]
async fn thin_apfs_snapshots() -> Result<RepairActionResult, String> {
    run_blocking(cleaner::repair::thin_apfs_snapshots).await?
}

#[tauri::command]
async fn rebuild_launch_services() -> Result<RepairActionResult, String> {
    run_blocking(cleaner::repair::rebuild_launch_services).await?
}

#[tauri::command]
async fn rebuild_spotlight_index() -> Result<RepairActionResult, String> {
    run_blocking(cleaner::repair::rebuild_spotlight_index).await?
}

#[tauri::command]
async fn restart_core_audio() -> Result<RepairActionResult, String> {
    run_blocking(cleaner::repair::restart_core_audio).await?
}

#[tauri::command]
async fn restart_bluetooth() -> Result<RepairActionResult, String> {
    run_blocking(cleaner::repair::restart_bluetooth).await?
}

#[tauri::command]
async fn verify_boot_disk() -> Result<RepairActionResult, String> {
    run_blocking(cleaner::repair::verify_boot_disk).await?
}

#[tauri::command]
async fn run_safe_repair_bundle() -> Result<RepairActionResult, String> {
    run_blocking(cleaner::repair::run_safe_repair_bundle).await
}

#[tauri::command]
async fn run_smart_scan() -> Result<ScanSummary, String> {
    run_blocking(cleaner::run_smart_scan).await
}

#[tauri::command]
async fn clean_items(paths: Vec<String>, use_trash: bool) -> Result<CleanResult, String> {
    run_blocking(move || cleaner::clean_items(paths, use_trash)).await
}

#[tauri::command]
fn reveal_in_finder(path: String) -> Result<(), String> {
    cleaner::system_info::reveal_in_finder(&path)
}

#[tauri::command]
async fn check_full_disk_access() -> Result<bool, String> {
    run_blocking(cleaner::system_info::check_full_disk_access).await
}

#[tauri::command]
fn open_full_disk_access_settings() -> Result<(), String> {
    cleaner::system_info::open_full_disk_access_settings()
}

fn build_app_menu<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
) -> tauri::Result<tauri::menu::Menu<R>> {
    let about_meta = AboutMetadata {
        name: Some("Sikat Cleaner".into()),
        version: Some(app.package_info().version.to_string()),
        comments: Some("Clean, optimize, and repair macOS — fast, free native utility.".into()),
        ..Default::default()
    };

    let check_updates_app = MenuItemBuilder::with_id("action-check-updates", "Check for Updates…")
        .build(app)?;

    // 1. App Menu (Sikat Cleaner)
    let app_submenu = SubmenuBuilder::new(app, "Sikat Cleaner")
        .item(&PredefinedMenuItem::about(
            app,
            Some("About Sikat Cleaner"),
            Some(about_meta),
        )?)
        .item(&check_updates_app)
        .separator()
        .item(&PredefinedMenuItem::services(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::hide(app, Some("Hide Sikat Cleaner"))?)
        .item(&PredefinedMenuItem::hide_others(app, None)?)
        .item(&PredefinedMenuItem::show_all(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::quit(app, Some("Quit Sikat Cleaner"))?)
        .build()?;

    // 2. Tools Menu (Cleaner Actions)
    let run_smart_care = MenuItemBuilder::with_id("action-smart-scan", "Run Smart Care")
        .accelerator("CmdOrCtrl+Shift+S")
        .build(app)?;
    let rescan_view = MenuItemBuilder::with_id("action-rescan", "Rescan Current View")
        .accelerator("CmdOrCtrl+R")
        .build(app)?;
    let purge_ram = MenuItemBuilder::with_id("action-purge-ram", "Purge Inactive RAM")
        .accelerator("CmdOrCtrl+Alt+M")
        .build(app)?;
    let flush_dns = MenuItemBuilder::with_id("action-flush-dns", "Flush DNS Cache")
        .accelerator("CmdOrCtrl+Alt+D")
        .build(app)?;

    let tools_submenu = SubmenuBuilder::new(app, "Tools")
        .item(&run_smart_care)
        .item(&rescan_view)
        .separator()
        .item(&purge_ram)
        .item(&flush_dns)
        .separator()
        .item(&PredefinedMenuItem::close_window(app, None)?)
        .build()?;

    // 3. Edit Menu (Standard macOS text input support)
    let edit_submenu = SubmenuBuilder::new(app, "Edit")
        .item(&PredefinedMenuItem::undo(app, None)?)
        .item(&PredefinedMenuItem::redo(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, None)?)
        .item(&PredefinedMenuItem::copy(app, None)?)
        .item(&PredefinedMenuItem::paste(app, None)?)
        .item(&PredefinedMenuItem::select_all(app, None)?)
        .build()?;

    // 4. View Menu (Section Navigation with Cmd+1..9)
    let nav_smart = MenuItemBuilder::with_id("nav-smart-scan", "Smart Care")
        .accelerator("CmdOrCtrl+1")
        .build(app)?;
    let nav_junk = MenuItemBuilder::with_id("nav-system-junk", "System Junk")
        .accelerator("CmdOrCtrl+2")
        .build(app)?;
    let nav_dev = MenuItemBuilder::with_id("nav-developer-junk", "Dev Artifacts")
        .accelerator("CmdOrCtrl+3")
        .build(app)?;
    let nav_dup = MenuItemBuilder::with_id("nav-duplicates", "Duplicates")
        .accelerator("CmdOrCtrl+4")
        .build(app)?;
    let nav_priv = MenuItemBuilder::with_id("nav-privacy", "Privacy")
        .accelerator("CmdOrCtrl+5")
        .build(app)?;
    let nav_lens = MenuItemBuilder::with_id("nav-space-lens", "Space Lens")
        .accelerator("CmdOrCtrl+6")
        .build(app)?;
    let nav_large = MenuItemBuilder::with_id("nav-large-files", "Large & Old Files")
        .build(app)?;
    let nav_apps = MenuItemBuilder::with_id("nav-app-manager", "Uninstaller")
        .accelerator("CmdOrCtrl+7")
        .build(app)?;
    let nav_startup = MenuItemBuilder::with_id("nav-startup-items", "Startup Items")
        .accelerator("CmdOrCtrl+8")
        .build(app)?;
    let nav_perf = MenuItemBuilder::with_id("nav-performance", "System Monitor")
        .accelerator("CmdOrCtrl+9")
        .build(app)?;
    let nav_opt = MenuItemBuilder::with_id("nav-optimize-repair", "Optimize & Repair")
        .accelerator("CmdOrCtrl+0")
        .build(app)?;

    let view_submenu = SubmenuBuilder::new(app, "View")
        .item(&nav_smart)
        .item(&nav_junk)
        .item(&nav_dev)
        .item(&nav_dup)
        .item(&nav_priv)
        .item(&nav_lens)
        .item(&nav_large)
        .item(&nav_apps)
        .item(&nav_startup)
        .item(&nav_perf)
        .item(&nav_opt)
        .separator()
        .item(&PredefinedMenuItem::fullscreen(app, None)?)
        .build()?;

    // 5. Window Menu
    let window_submenu = SubmenuBuilder::new(app, "Window")
        .item(&PredefinedMenuItem::minimize(app, None)?)
        .item(&PredefinedMenuItem::maximize(app, Some("Zoom"))?)
        .separator()
        .item(&PredefinedMenuItem::close_window(app, None)?)
        .build()?;

    // 6. Help Menu
    let full_disk_access =
        MenuItemBuilder::with_id("help-full-disk-access", "Grant Full Disk Access…").build(app)?;
    let open_home =
        MenuItemBuilder::with_id("help-reveal-home", "Open Home Folder in Finder").build(app)?;
    let check_updates_help =
        MenuItemBuilder::with_id("help-check-updates", "Check for Updates…").build(app)?;

    let help_submenu = SubmenuBuilder::new(app, "Help")
        .item(&full_disk_access)
        .item(&open_home)
        .separator()
        .item(&check_updates_help)
        .build()?;

    MenuBuilder::new(app)
        .item(&app_submenu)
        .item(&tools_submenu)
        .item(&edit_submenu)
        .item(&view_submenu)
        .item(&window_submenu)
        .item(&help_submenu)
        .build()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let menu = build_app_menu(app.handle())?;
            app.set_menu(menu)?;
            Ok(())
        })
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            match id {
                "nav-smart-scan" => {
                    let _ = app.emit("menu:navigate", "smart-scan");
                }
                "nav-system-junk" => {
                    let _ = app.emit("menu:navigate", "system-junk");
                }
                "nav-developer-junk" => {
                    let _ = app.emit("menu:navigate", "developer-junk");
                }
                "nav-duplicates" => {
                    let _ = app.emit("menu:navigate", "duplicates");
                }
                "nav-privacy" => {
                    let _ = app.emit("menu:navigate", "privacy");
                }
                "nav-space-lens" => {
                    let _ = app.emit("menu:navigate", "space-lens");
                }
                "nav-large-files" => {
                    let _ = app.emit("menu:navigate", "large-files");
                }
                "nav-app-manager" => {
                    let _ = app.emit("menu:navigate", "app-manager");
                }
                "nav-startup-items" => {
                    let _ = app.emit("menu:navigate", "startup-items");
                }
                "nav-performance" => {
                    let _ = app.emit("menu:navigate", "performance");
                }
                "nav-optimize-repair" => {
                    let _ = app.emit("menu:navigate", "optimize-repair");
                }
                "action-smart-scan" => {
                    let _ = app.emit("menu:navigate", "smart-scan");
                    let _ = app.emit("menu:run-smart-scan", ());
                }
                "action-rescan" => {
                    let _ = app.emit("menu:rescan", ());
                }
                "action-purge-ram" => {
                    let _ = app.emit("menu:navigate", "performance");
                    let _ = app.emit("menu:purge-ram", ());
                }
                "action-flush-dns" => {
                    let _ = app.emit("menu:navigate", "performance");
                    let _ = app.emit("menu:flush-dns", ());
                }
                "action-check-updates" | "help-check-updates" => {
                    let _ = app.emit("menu:check-updates", ());
                }
                "help-full-disk-access" => {
                    let _ = cleaner::system_info::open_full_disk_access_settings();
                }
                "help-reveal-home" => {
                    if let Some(home) = dirs::home_dir() {
                        let _ = cleaner::system_info::reveal_in_finder(&home.to_string_lossy());
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_memory_stats,
            get_disk_stats,
            get_system_monitor,
            terminate_process,
            purge_memory,
            flush_dns_cache,
            rebuild_quicklook_cache,
            clear_font_caches,
            restart_finder,
            scan_system_junk,
            scan_developer_junk,
            scan_project_node_modules,
            scan_project_artifacts,
            detect_dev_workspaces,
            scan_duplicates,
            scan_privacy_traces,
            scan_applications,
            uninstall_app,
            reset_app,
            scan_orphaned_leftovers,
            scan_large_files,
            scan_installers_and_archives,
            scan_storage_overview,
            scan_folder_lens,
            scan_startup_items,
            toggle_startup_item,
            remove_startup_item,
            scan_brew_services,
            toggle_brew_service,
            scan_background_extensions,
            remove_background_extension,
            scan_runtime_versions,
            run_bottleneck_audit,
            apply_lightweight_tweak,
            apply_lightweight_preset,
            open_system_settings_pane,
            analyze_shell_profile,
            optimize_shell_profile,
            restore_shell_profile,
            scan_system_data_xray,
            thin_apfs_snapshots,
            rebuild_launch_services,
            rebuild_spotlight_index,
            restart_core_audio,
            restart_bluetooth,
            verify_boot_disk,
            run_safe_repair_bundle,
            run_smart_scan,
            clean_items,
            reveal_in_finder,
            check_full_disk_access,
            open_full_disk_access_settings,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
