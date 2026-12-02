pub mod commands;
pub mod core;
pub mod menu;
pub mod models;
pub mod platform;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            menu::install_menu(app)?;
            Ok(())
        })
        .on_menu_event(|app, event| {
            menu::handle_menu_event(app, event);
        })
        .invoke_handler(tauri::generate_handler![
            // Platform & OS Integration
            commands::platform::get_platform_info,
            commands::platform::reveal_in_file_manager,
            commands::platform::check_full_disk_access,
            commands::platform::open_full_disk_access_settings,
            commands::platform::open_system_settings_pane,
            // System Telemetry & Maintenance
            commands::system::get_memory_stats,
            commands::system::get_disk_stats,
            commands::system::get_system_monitor,
            commands::system::terminate_process,
            commands::system::purge_memory,
            commands::system::flush_dns_cache,
            commands::system::rebuild_preview_cache,
            commands::system::clear_font_caches,
            commands::system::restart_file_manager,
            // Cleanup & Dev Artifacts
            commands::cleanup::run_smart_scan,
            commands::cleanup::clean_items,
            commands::cleanup::scan_system_junk,
            commands::cleanup::scan_developer_junk,
            commands::cleanup::scan_project_node_modules,
            commands::cleanup::scan_project_artifacts,
            commands::cleanup::detect_dev_workspaces,
            commands::cleanup::scan_runtime_versions,
            commands::cleanup::scan_privacy_traces,
            // Storage Analysis
            commands::storage::scan_duplicates,
            commands::storage::scan_large_files,
            commands::storage::scan_installers_and_archives,
            commands::storage::scan_storage_overview,
            commands::storage::scan_folder_lens,
            // Application Management
            commands::apps::scan_applications,
            commands::apps::uninstall_app,
            commands::apps::reset_app,
            commands::apps::scan_orphaned_leftovers,
            // Startup, Services & Background Tasks
            commands::startup::scan_startup_items,
            commands::startup::toggle_startup_item,
            commands::startup::remove_startup_item,
            commands::startup::scan_background_services,
            commands::startup::toggle_background_service,
            commands::startup::scan_background_extensions,
            commands::startup::remove_background_extension,
            // Optimize, Shell Profiler & Repair Center
            commands::optimize::run_bottleneck_audit,
            commands::optimize::apply_lightweight_tweak,
            commands::optimize::apply_lightweight_preset,
            commands::optimize::analyze_shell_profile,
            commands::optimize::optimize_shell_profile,
            commands::optimize::restore_shell_profile,
            commands::optimize::get_repair_tasks,
            commands::optimize::run_repair_task,
            commands::optimize::scan_system_data_xray,
            commands::optimize::run_safe_repair_bundle,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
