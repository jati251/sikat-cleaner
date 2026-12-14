use crate::core::process::silent_command;
use crate::core::system_monitor::get_memory_stats;
use crate::models::{DiskStats, MemoryStats};
use crate::platform::windows::capabilities::system_drive_letter;
use crate::platform::windows::safety::run_admin_command;
use std::fs;
use std::path::Path;
use sysinfo::Disks;

const PROTECTED_PROCESS_NAMES: &[&str] = &[
    "system",
    "registry",
    "smss.exe",
    "csrss.exe",
    "wininit.exe",
    "winlogon.exe",
    "services.exe",
    "lsass.exe",
    "svchost.exe",
    "dwm.exe",
    "explorer.exe",
    "fontdrvhost.exe",
    "sihost.exe",
    "ctfmon.exe",
    "taskhostw.exe",
    "runtimebroker.exe",
    "startmenuexperiencehost.exe",
    "shellexperiencehost.exe",
    "searchhost.exe",
    "searchindexer.exe",
    "securityhealthservice.exe",
    "msmpeng.exe",
    "memory compression",
    "audiodg.exe",
    "spoolsv.exe",
    "conhost.exe",
    "tauri-app.exe",
    "sikat cleaner.exe",
    "sikat-cleaner.exe",
];

pub fn is_os_protected_process(name: &str) -> bool {
    let lower = name.to_lowercase();
    PROTECTED_PROCESS_NAMES.iter().any(|p| lower == *p)
}

pub fn default_cpu_brand() -> String {
    "Windows Processor".to_string()
}

pub fn resolve_process_app_group(exe: Option<&Path>, proc_name: &str) -> String {
    let stem = proc_name
        .strip_suffix(".exe")
        .or_else(|| proc_name.strip_suffix(".EXE"))
        .unwrap_or(proc_name);

    match stem.to_lowercase().as_str() {
        "chrome" => return "Google Chrome".to_string(),
        "msedge" | "msedgewebview2" => return "Microsoft Edge".to_string(),
        "brave" => return "Brave Browser".to_string(),
        "firefox" => return "Mozilla Firefox".to_string(),
        "code" => return "Visual Studio Code".to_string(),
        "cursor" => return "Cursor".to_string(),
        "discord" => return "Discord".to_string(),
        "slack" => return "Slack".to_string(),
        "spotify" => return "Spotify".to_string(),
        "explorer" => return "File Explorer".to_string(),
        _ => {}
    }

    if let Some(exe_path) = exe {
        if let Some(parent) = exe_path.parent().and_then(|p| p.file_name()) {
            let folder = parent.to_string_lossy();
            let fl = folder.to_lowercase();
            if !matches!(
                fl.as_str(),
                "system32" | "syswow64" | "windows" | "bin" | "application" | "app" | "resources"
            ) && fl.contains(&stem.to_lowercase())
            {
                return folder.to_string();
            }
        }
    }

    stem.to_string()
}

pub fn collect_disk_stats(disks: &Disks) -> Vec<DiskStats> {
    let sys_drive = format!("{}\\", system_drive_letter()).to_lowercase();
    let mut results = Vec::new();

    for disk in disks.list() {
        let total = disk.total_space();
        if total == 0 {
            continue;
        }
        let mount_point = disk.mount_point().to_string_lossy().to_string();
        let available = disk.available_space();
        let used = total.saturating_sub(available);
        let raw_name = disk.name().to_string_lossy().trim().to_string();
        let is_primary = mount_point.to_lowercase() == sys_drive;
        let drive_tag = mount_point.trim_end_matches('\\');
        let name = if raw_name.is_empty() {
            format!("Local Disk ({})", drive_tag)
        } else {
            format!("{} ({})", raw_name, drive_tag)
        };

        results.push(DiskStats {
            total_bytes: total,
            available_bytes: available,
            used_bytes: used,
            mount_point,
            name,
            is_primary,
        });
    }

    results.sort_by(|a, b| {
        b.is_primary
            .cmp(&a.is_primary)
            .then_with(|| a.mount_point.cmp(&b.mount_point))
    });
    results
}

#[link(name = "kernel32")]
extern "system" {
    fn OpenProcess(dw_desired_access: u32, b_inherit_handle: i32, dw_process_id: u32) -> *mut core::ffi::c_void;
    fn CloseHandle(h_object: *mut core::ffi::c_void) -> i32;
    fn K32EmptyWorkingSet(h_process: *mut core::ffi::c_void) -> i32;
}

/// Trim working sets of accessible user processes natively via Win32 `K32EmptyWorkingSet`
/// (zero PowerShell / C# compiler overhead and no Defender/CLM friction).
pub fn purge_memory() -> Result<MemoryStats, String> {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System};

    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    const PROCESS_SET_QUOTA: u32 = 0x0100;

    let mut sys = System::new();
    sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing());

    for pid in sys.processes().keys() {
        let pid_u32 = pid.as_u32();
        if pid_u32 <= 4 {
            continue;
        }
        unsafe {
            let handle = OpenProcess(
                PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_QUOTA,
                0,
                pid_u32,
            );
            if !handle.is_null() {
                let _ = K32EmptyWorkingSet(handle);
                let _ = CloseHandle(handle);
            }
        }
    }

    Ok(get_memory_stats())
}

pub fn flush_dns_cache() -> Result<String, String> {
    let out = silent_command("ipconfig")
        .arg("/flushdns")
        .output()
        .map_err(|e| format!("Failed to invoke ipconfig: {}", e))?;

    if out.status.success() {
        Ok("Windows DNS resolver cache flushed successfully.".to_string())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

pub fn rebuild_preview_cache() -> Result<String, String> {
    let Some(local) = dirs::data_local_dir() else {
        return Err("Could not locate LocalAppData directory.".to_string());
    };
    let explorer_dir = local.join("Microsoft\\Windows\\Explorer");
    if !explorer_dir.exists() {
        return Ok("Explorer thumbnail cache directory is already empty.".to_string());
    }

    let mut removed = 0usize;
    if let Ok(entries) = fs::read_dir(&explorer_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            let name = entry.file_name().to_string_lossy().to_lowercase();
            if (name.starts_with("thumbcache_") || name.starts_with("iconcache_"))
                && name.ends_with(".db")
            {
                if fs::remove_file(&p).is_ok() {
                    removed += 1;
                }
            }
        }
    }

    // Refresh Explorer icon cache via ie4uinit
    let _ = silent_command("ie4uinit.exe").arg("-show").output();
    let _ = silent_command("ie4uinit.exe").arg("-ClearIconCache").output();

    Ok(format!(
        "Refreshed Windows thumbnail & icon cache ({} stale database(s) cleared).",
        removed
    ))
}

pub fn clear_font_caches() -> Result<String, String> {
    let mut cleared = 0usize;
    if let Some(local) = dirs::data_local_dir() {
        let user_font_cache = local.join("FontCache");
        if user_font_cache.is_dir() {
            if let Ok(entries) = fs::read_dir(&user_font_cache) {
                for entry in entries.flatten() {
                    if fs::remove_file(entry.path()).is_ok() {
                        cleared += 1;
                    }
                }
            }
        }
    }

    // Also attempt restarting Windows FontCache service via UAC if no user cache was cleared
    if cleared == 0 {
        let script = r#"
Stop-Service -Name 'FontCache' -Force -ErrorAction SilentlyContinue
Get-ChildItem "$env:WinDir\ServiceProfiles\LocalService\AppData\Local\FontCache\*" -Force -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
Start-Service -Name 'FontCache' -ErrorAction SilentlyContinue
Write-Output 'Windows FontCache service restarted and cache rebuilt.'
"#;
        return run_admin_command(script);
    }

    Ok(format!(
        "Cleared {} Windows user font cache file(s).",
        cleared
    ))
}

pub fn restart_file_manager() -> Result<String, String> {
    let _ = silent_command("taskkill")
        .args(["/F", "/IM", "explorer.exe"])
        .output();

    silent_command("explorer.exe")
        .spawn()
        .map_err(|e| format!("Failed to relaunch File Explorer: {}", e))?;

    Ok("File Explorer restarted successfully.".to_string())
}

pub fn reveal_in_file_manager(path: &str) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let normalized = path.replace('/', "\\");
    let target = Path::new(&normalized);
    // Select both files and non-root folders in their parent Explorer window (matches macOS `open -R`)
    if target.parent().is_some() {
        silent_command("explorer.exe")
            .raw_arg(format!("/select,\"{}\"", normalized.replace('"', "")))
            .spawn()
            .map_err(|e| e.to_string())?;
    } else {
        silent_command("explorer.exe")
            .arg(&normalized)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn check_full_disk_access() -> bool {
    true
}

pub fn open_full_disk_access_settings() -> Result<(), String> {
    open_system_settings_pane("storage")
}

pub fn open_system_settings_pane(pane: &str) -> Result<(), String> {
    let uri = match pane {
        "network-extensions" | "login-items" | "startup" => "ms-settings:startupapps",
        "siri" | "spotlight" => "ms-settings:search-permissions",
        "accessibility" | "display" => "ms-settings:easeofaccess-visualeffects",
        "battery" => "ms-settings:powersleep",
        "storage" => "ms-settings:storagesense",
        _ => return Err(format!("Unsupported Windows Settings pane: {}", pane)),
    };

    silent_command("cmd.exe")
        .args(["/C", "start", "", uri])
        .spawn()
        .map_err(|e| format!("Failed to open Windows Settings: {}", e))?;
    Ok(())
}
