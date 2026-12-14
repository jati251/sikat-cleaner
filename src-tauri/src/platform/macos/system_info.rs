use crate::core::process::silent_command;
use crate::core::system_monitor::get_memory_stats;
use crate::models::{DiskStats, MemoryStats};
use std::path::Path;
use sysinfo::Disks;

const PROTECTED_PROCESS_NAMES: &[&str] = &[
    "kernel_task",
    "launchd",
    "windowserver",
    "loginwindow",
    "finder",
    "dock",
    "systemuiserver",
    "mds",
    "mds_stores",
    "coreaudiod",
    "bluetoothd",
    "configd",
    "securityd",
    "cfprefsd",
    "distnoted",
    "trustd",
    "opendirectoryd",
    "usereventagent",
    "tauri-app",
    "sikat cleaner",
    "cekcok sikat cleaner",
];

pub fn is_os_protected_process(name: &str) -> bool {
    let lower = name.to_lowercase();
    PROTECTED_PROCESS_NAMES.iter().any(|p| lower == *p)
}

pub fn default_cpu_brand() -> String {
    "Apple Silicon / macOS CPU".to_string()
}

pub fn resolve_process_app_group(exe: Option<&Path>, proc_name: &str) -> String {
    exe.and_then(|exe_path| {
        let exe_str = exe_path.to_string_lossy();
        let app_idx = exe_str.find(".app/")?;
        let prefix = &exe_str[..app_idx + 4];
        prefix.rsplit('/').next().map(|s| s.to_string())
    })
    .unwrap_or_else(|| proc_name.to_string())
}

pub fn collect_disk_stats(disks: &Disks) -> Vec<DiskStats> {
    let mut results = Vec::new();
    for disk in disks.list() {
        let mount_point = disk.mount_point().to_string_lossy().to_string();
        if mount_point == "/" || mount_point.starts_with("/Volumes") {
            let total = disk.total_space();
            let available = disk.available_space();
            let used = total.saturating_sub(available);
            let name = disk.name().to_string_lossy().to_string();
            let is_primary = mount_point == "/";

            results.push(DiskStats {
                total_bytes: total,
                available_bytes: available,
                used_bytes: used,
                mount_point,
                name: if name.is_empty() {
                    "Macintosh HD".to_string()
                } else {
                    name
                },
                is_primary,
            });
        }
    }

    results.sort_by_key(|d| if d.is_primary { 0 } else { 1 });
    results
}

pub fn purge_memory() -> Result<MemoryStats, String> {
    let out = silent_command("/usr/sbin/purge")
        .output()
        .map_err(|e| format!("Failed to invoke /usr/sbin/purge: {}", e))?;

    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        if stderr.to_lowercase().contains("superuser")
            || stderr.to_lowercase().contains("permission")
            || stderr.to_lowercase().contains("operation not permitted")
            || out.status.code() == Some(1)
        {
            return Err(
                "macOS requires administrator privileges to run /usr/sbin/purge. Run `sudo purge` in Terminal to force-clear disk buffers.".to_string(),
            );
        }
        return Err(if stderr.is_empty() {
            "Memory purge failed with non-zero status.".to_string()
        } else {
            stderr
        });
    }

    Ok(get_memory_stats())
}

pub fn flush_dns_cache() -> Result<String, String> {
    let out = silent_command("/usr/bin/dscacheutil")
        .arg("-flushcache")
        .output()
        .map_err(|e| e.to_string())?;

    if out.status.success() {
        let hup_ok = silent_command("/usr/bin/killall")
            .args(["-HUP", "mDNSResponder"])
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        if hup_ok {
            Ok("DNS cache flushed and mDNSResponder signaled.".to_string())
        } else {
            Ok("User DNS cache flushed via dscacheutil (mDNSResponder reload requires admin privileges).".to_string())
        }
    } else {
        Err(String::from_utf8_lossy(&out.stderr).to_string())
    }
}

pub fn rebuild_preview_cache() -> Result<String, String> {
    let _ = silent_command("/usr/bin/qlmanage").arg("-r").output();
    let out = silent_command("/usr/bin/qlmanage")
        .args(["-r", "cache"])
        .output()
        .map_err(|e| e.to_string())?;

    if out.status.success() {
        Ok("QuickLook thumbnail cache rebuilt successfully.".to_string())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).to_string())
    }
}

pub fn clear_font_caches() -> Result<String, String> {
    // Apple removed `/usr/bin/atsutil` starting in macOS 14 Sonoma / 15 Sequoia.
    if Path::new("/usr/bin/atsutil").exists() {
        let out = silent_command("/usr/bin/atsutil")
            .args(["databases", "-removeUser"])
            .output()
            .map_err(|e| e.to_string())?;

        if out.status.success() {
            return Ok("User font caches cleared successfully.".to_string());
        } else {
            return Err(String::from_utf8_lossy(&out.stderr).to_string());
        }
    }

    // Modern macOS (Sonoma/Sequoia+): clear user FontRegistry cache directory if present
    if let Some(home) = dirs::home_dir() {
        let font_cache = home.join("Library/Caches/com.apple.FontRegistry");
        if font_cache.exists() {
            let _ = std::fs::remove_dir_all(&font_cache);
        }
    }
    Ok("User font registry cache cleared (modern macOS automatically rebuilds font caches via fontd).".to_string())
}

pub fn restart_file_manager() -> Result<String, String> {
    let out = silent_command("/usr/bin/killall")
        .arg("Finder")
        .output()
        .map_err(|e| e.to_string())?;

    if out.status.success() {
        Ok("Finder restarted successfully.".to_string())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).to_string())
    }
}

pub fn reveal_in_file_manager(path: &str) -> Result<(), String> {
    let status = silent_command("/usr/bin/open")
        .args(["-R", path])
        .status()
        .map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("Finder could not reveal path: {}", path))
    }
}

pub fn check_full_disk_access() -> bool {
    if let Some(home) = dirs::home_dir() {
        let safari_dir = home.join("Library/Safari");
        if safari_dir.exists() {
            return std::fs::read_dir(&safari_dir).is_ok();
        }
        let mail_dir = home.join("Library/Mail");
        if mail_dir.exists() {
            return std::fs::read_dir(&mail_dir).is_ok();
        }
    }
    std::fs::read_dir("/Library/Application Support/com.apple.TCC").is_ok()
}

pub fn open_full_disk_access_settings() -> Result<(), String> {
    silent_command("/usr/bin/open")
        .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles")
        .status()
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn open_system_settings_pane(pane: &str) -> Result<(), String> {
    let url = match pane {
        "network-extensions" | "login-items" | "startup" => {
            "x-apple.systempreferences:com.apple.LoginItems-Settings.extension"
        }
        "siri" | "spotlight" => "x-apple.systempreferences:com.apple.Siri-Settings.extension",
        "accessibility" | "display" => {
            "x-apple.systempreferences:com.apple.Accessibility-Settings.extension?Seeing_Display"
        }
        "battery" => "x-apple.systempreferences:com.apple.Battery-Settings.extension",
        "storage" => "x-apple.systempreferences:com.apple.settings.Storage",
        _ => return Err(format!("Unsupported System Settings pane: {}", pane)),
    };

    silent_command("/usr/bin/open")
        .arg(url)
        .status()
        .map_err(|e| format!("Failed to open System Settings: {}", e))?;
    Ok(())
}
