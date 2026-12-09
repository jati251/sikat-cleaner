use crate::core::scan_summary::empty_summary;
use crate::core::system_monitor::get_memory_stats;
use crate::models::{
    AppItem, BackgroundExtensionItem, BackgroundServiceItem, CleanItem, DiskStats,
    LightweightTweaksState, MemoryStats, OptimizationReport, PlatformCapabilities, PlatformInfo,
    RepairActionResult, RepairTaskMeta, ScanSummary, ShellProfileReport, StartupItem,
    SystemDataXray,
};
use std::path::{Path, PathBuf};
use sysinfo::Disks;

pub mod capabilities {
    use super::*;

    pub fn default_root_path() -> String {
        "/".to_string()
    }

    pub fn default_root_label() -> String {
        "Root".to_string()
    }

    pub fn permission_denied_message() -> String {
        "Permission denied while accessing this directory.".to_string()
    }

    pub fn user_media_and_doc_dirs(home: &Path) -> Vec<PathBuf> {
        vec![
            home.join("Downloads"),
            home.join("Documents"),
            home.join("Videos"),
            home.join("Desktop"),
            home.join("Pictures"),
            home.join("Music"),
        ]
    }

    pub fn is_excluded_home_scan_dir(_name: &str) -> bool {
        false
    }

    pub fn installer_and_archive_extensions() -> &'static [&'static str] {
        &["deb", "rpm", "appimage", "iso", "zip", "tar", "gz", "tgz", "7z", "rar", "xz", "bz2"]
    }

    pub fn storage_overview_extra_roots() -> Vec<(String, PathBuf, bool)> {
        Vec::new()
    }

    pub fn get_platform_info() -> PlatformInfo {
        let home_dir = dirs::home_dir()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|| "/".to_string());
        PlatformInfo {
            os: std::env::consts::OS.to_string(),
            arch: std::env::consts::ARCH.to_string(),
            os_label: "Linux".to_string(),
            device_noun: "System".to_string(),
            file_manager_name: "Files".to_string(),
            trash_name: "Trash".to_string(),
            settings_app_name: "Settings".to_string(),
            shell_name: "Shell".to_string(),
            shell_profile_label: "~/.bashrc".to_string(),
            root_path: "/".to_string(),
            root_label: "Root".to_string(),
            apps_dir_path: "/usr/share/applications".to_string(),
            media_dir_label: "Videos".to_string(),
            media_dir_path: "~/Videos".to_string(),
            path_separator: "/".to_string(),
            home_dir,
            installer_extensions: vec!["deb".to_string(), "rpm".to_string(), "iso".to_string()],
            installer_label: ".deb/.rpm".to_string(),
            workspace_placeholder: "~/code or ~/projects".to_string(),
            capabilities: PlatformCapabilities {
                full_disk_access: false,
                rosetta_audit: false,
                window_overlay_titlebar: false,
                uses_si_bytes: true,
                brew_services: false,
                windows_services: false,
                apfs_snapshots: false,
                shell_profiler: false,
            },
        }
    }
}

pub mod safety {
    use super::*;

    pub fn is_virtual_clean_target(_path_str: &str) -> bool {
        false
    }

    pub fn virtual_target_size(_path_str: &str) -> Option<u64> {
        None
    }

    pub fn try_handle_special_delete(_path_str: &str) -> Option<Result<(), String>> {
        None
    }

    pub fn is_os_safe_to_delete(p: &Path) -> bool {
        let forbidden = ["/bin", "/sbin", "/usr", "/etc", "/dev", "/proc", "/sys", "/boot", "/lib"];
        for prefix in forbidden {
            let pp = Path::new(prefix);
            if p == pp || p.starts_with(pp) {
                return false;
            }
        }
        p != Path::new("/")
    }

    pub fn should_empty_in_place(_p: &Path) -> bool {
        false
    }

    pub fn is_admin_cleanable_system_cache(_path: &Path) -> bool {
        false
    }

    pub fn delete_with_admin_privileges(_path: &Path) -> Result<(), String> {
        Err("Elevated deletion is not supported on this OS.".to_string())
    }
}

pub mod system_info {
    use super::*;

    pub fn is_os_protected_process(name: &str) -> bool {
        matches!(name.to_lowercase().as_str(), "systemd" | "init" | "tauri-app" | "sikat cleaner")
    }

    pub fn default_cpu_brand() -> String {
        "CPU".to_string()
    }

    pub fn resolve_process_app_group(_exe: Option<&Path>, proc_name: &str) -> String {
        proc_name.to_string()
    }

    pub fn collect_disk_stats(disks: &Disks) -> Vec<DiskStats> {
        disks
            .list()
            .iter()
            .filter(|d| d.total_space() > 0)
            .map(|d| {
                let mp = d.mount_point().to_string_lossy().to_string();
                let total = d.total_space();
                let available = d.available_space();
                DiskStats {
                    total_bytes: total,
                    available_bytes: available,
                    used_bytes: total.saturating_sub(available),
                    is_primary: mp == "/",
                    mount_point: mp,
                    name: d.name().to_string_lossy().to_string(),
                }
            })
            .collect()
    }

    pub fn purge_memory() -> Result<MemoryStats, String> {
        Ok(get_memory_stats())
    }

    pub fn flush_dns_cache() -> Result<String, String> {
        Err("DNS flush not configured for this OS.".to_string())
    }

    pub fn rebuild_preview_cache() -> Result<String, String> {
        Err("Thumbnail rebuild not configured for this OS.".to_string())
    }

    pub fn clear_font_caches() -> Result<String, String> {
        Err("Font cache clear not configured for this OS.".to_string())
    }

    pub fn restart_file_manager() -> Result<String, String> {
        Err("File manager restart not configured for this OS.".to_string())
    }

    pub fn reveal_in_file_manager(path: &str) -> Result<(), String> {
        crate::core::process::silent_command("xdg-open")
            .arg(path)
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn check_full_disk_access() -> bool {
        true
    }

    pub fn open_full_disk_access_settings() -> Result<(), String> {
        Ok(())
    }

    pub fn open_system_settings_pane(_pane: &str) -> Result<(), String> {
        Err("System Settings integration is not available on this OS.".to_string())
    }
}

pub mod system_junk {
    use super::*;
    pub fn scan_system_junk() -> ScanSummary {
        empty_summary()
    }
}

pub mod dev_junk {
    use super::*;
    pub fn scan_os_dev_junk(_home: &Path) -> Vec<CleanItem> {
        Vec::new()
    }
}

pub mod privacy {
    use super::*;
    pub fn scan_privacy_traces() -> ScanSummary {
        empty_summary()
    }
}

pub mod apps {
    use super::*;
    pub fn scan_applications() -> Vec<AppItem> {
        Vec::new()
    }
    pub fn uninstall_app(_: &str, _: &[String], _: Option<&str>) -> Result<(), String> {
        Err("App uninstall is not supported on this OS.".to_string())
    }
    pub fn reset_app(_: &[String]) -> Result<u64, String> {
        Ok(0)
    }
    pub fn scan_orphaned_leftovers() -> ScanSummary {
        empty_summary()
    }
}

pub mod startup {
    use super::*;
    pub fn scan_startup_items() -> Vec<StartupItem> {
        Vec::new()
    }
    pub fn toggle_startup_item(_: &str, _: bool) -> Result<(), String> {
        Err("Startup item management is not supported on this OS.".to_string())
    }
    pub fn remove_startup_item(_: &str) -> Result<(), String> {
        Err("Startup item removal is not supported on this OS.".to_string())
    }
    pub fn scan_background_services() -> Vec<BackgroundServiceItem> {
        Vec::new()
    }
    pub fn toggle_background_service(_: &str, _: bool) -> Result<String, String> {
        Err("Service management is not supported on this OS.".to_string())
    }
    pub fn scan_background_extensions() -> Vec<BackgroundExtensionItem> {
        Vec::new()
    }
    pub fn remove_background_extension(_: &str) -> Result<(), String> {
        Err("Extension removal is not supported on this OS.".to_string())
    }
}

pub mod optimizer {
    use super::*;
    pub fn run_bottleneck_audit() -> OptimizationReport {
        OptimizationReport {
            health_score: 100,
            issues: Vec::new(),
            battery: None,
            power_assertions: Vec::new(),
            rosetta_apps: Vec::new(),
            tweaks: LightweightTweaksState {
                items: Vec::new(),
                preset_active: false,
                partial_notice: None,
            },
            orphan_startup_count: 0,
            crash_loop_count: 0,
            running_services_count: 0,
        }
    }
    pub fn apply_lightweight_tweak(_: &str, _: bool) -> Result<LightweightTweaksState, String> {
        Err("Tweaks are not supported on this OS.".to_string())
    }
    pub fn apply_lightweight_preset(_: bool) -> Result<LightweightTweaksState, String> {
        Err("Tweaks are not supported on this OS.".to_string())
    }
    pub fn analyze_shell_profile() -> ShellProfileReport {
        ShellProfileReport {
            shell_name: "Shell".to_string(),
            profile_path: String::new(),
            exists: false,
            startup_ms: 0,
            bottlenecks: Vec::new(),
            duplicate_path_count: 0,
            can_auto_optimize: false,
            has_backup: false,
        }
    }
    pub fn optimize_shell_profile() -> Result<ShellProfileReport, String> {
        Err("Shell optimization is not supported on this OS.".to_string())
    }
    pub fn restore_shell_profile() -> Result<ShellProfileReport, String> {
        Err("Shell restore is not supported on this OS.".to_string())
    }
}

pub mod repair {
    use super::*;
    pub fn get_repair_tasks() -> Vec<RepairTaskMeta> {
        Vec::new()
    }
    pub fn run_repair_task(_: &str) -> Result<RepairActionResult, String> {
        Err("Repair actions are not supported on this OS.".to_string())
    }
    pub fn scan_system_data_xray() -> SystemDataXray {
        SystemDataXray {
            total_accounted_bytes: 0,
            subtitle: "System Data X-Ray is unavailable on this OS.".to_string(),
            storage_settings_label: "Storage".to_string(),
            snapshots: None,
            buckets: Vec::new(),
        }
    }
    pub fn run_safe_repair_bundle() -> RepairActionResult {
        RepairActionResult {
            success: false,
            title: "Safe Repair Routine".to_string(),
            summary: "Not supported on this OS.".to_string(),
            details: Vec::new(),
        }
    }
}
