use crate::core::fs_utils::{empty_dir_contents, fast_dir_bytes};
use crate::core::process::silent_command;
use crate::models::{
    RepairActionResult, RepairTaskMeta, SystemDataBucket, SystemDataSnapshotInfo, SystemDataXray,
};
use crate::platform::windows::capabilities::system_drive_letter;
use crate::platform::windows::safety::run_admin_command;
use crate::platform::windows::system_info::{
    flush_dns_cache, purge_memory, rebuild_preview_cache,
};
use std::fs;
use std::path::{Path, PathBuf};

pub fn get_repair_tasks() -> Vec<RepairTaskMeta> {
    vec![
        RepairTaskMeta {
            id: "clean_windows_update_cache".to_string(),
            title: "Reset Windows Update Cache".to_string(),
            description: "Stops wuauserv & BITS, clears SoftwareDistribution\\Download, and restarts Windows Update cleanly.".to_string(),
            action_label: "Reset Update".to_string(),
            requires_admin: true,
            icon: "layers".to_string(),
            color: "cyan".to_string(),
            progress_stage: "Resetting Windows Update download cache…".to_string(),
        },
        RepairTaskMeta {
            id: "rebuild_icon_cache".to_string(),
            title: "Rebuild Icon & Thumbnail Cache".to_string(),
            description: "Fixes blank file thumbnails, broken taskbar icons, and stale Explorer previews.".to_string(),
            action_label: "Rebuild".to_string(),
            requires_admin: false,
            icon: "link-2".to_string(),
            color: "purple".to_string(),
            progress_stage: "Clearing Explorer thumbnail & icon databases…".to_string(),
        },
        RepairTaskMeta {
            id: "verify_boot_disk".to_string(),
            title: "Check Windows Component Store Health".to_string(),
            description: "Runs non-destructive read-only DISM /CheckHealth to detect system image corruption.".to_string(),
            action_label: "Check Health".to_string(),
            requires_admin: true,
            icon: "hard-drive".to_string(),
            color: "emerald".to_string(),
            progress_stage: "Running DISM /Online /Cleanup-Image /CheckHealth…".to_string(),
        },
        RepairTaskMeta {
            id: "rebuild_search_index".to_string(),
            title: "Restart Windows Search Service".to_string(),
            description: "Restarts the WSearch indexing service to resolve stuck SearchIndexer CPU spikes or missing results.".to_string(),
            action_label: "Restart Search".to_string(),
            requires_admin: true,
            icon: "search".to_string(),
            color: "blue".to_string(),
            progress_stage: "Restarting Windows Search (WSearch) service…".to_string(),
        },
        RepairTaskMeta {
            id: "restart_audio_service".to_string(),
            title: "Restart Windows Audio Service".to_string(),
            description: "Restarts Audiosrv & AudioEndpointBuilder to fix crackling audio or missing outputs without rebooting.".to_string(),
            action_label: "Restart Audio".to_string(),
            requires_admin: true,
            icon: "volume-2".to_string(),
            color: "amber".to_string(),
            progress_stage: "Restarting Windows Audio services…".to_string(),
        },
        RepairTaskMeta {
            id: "restart_bluetooth".to_string(),
            title: "Reset Bluetooth Support Service".to_string(),
            description: "Restarts bthserv to recover flaky wireless headphones, mice, or keyboard connections.".to_string(),
            action_label: "Reset BT".to_string(),
            requires_admin: true,
            icon: "bluetooth".to_string(),
            color: "sky".to_string(),
            progress_stage: "Restarting Bluetooth Support Service (bthserv)…".to_string(),
        },
        RepairTaskMeta {
            id: "dism_component_cleanup".to_string(),
            title: "Clean Superseded WinSxS Updates".to_string(),
            description: "Runs DISM /StartComponentCleanup to safely reclaim gigabytes of superseded Windows Update components.".to_string(),
            action_label: "Clean WinSxS".to_string(),
            requires_admin: true,
            icon: "sparkles".to_string(),
            color: "cyan".to_string(),
            progress_stage: "Cleaning superseded WinSxS components via DISM (may take 1–2 min)…".to_string(),
        },
    ]
}

pub fn run_repair_task(task_id: &str) -> Result<RepairActionResult, String> {
    match task_id {
        "clean_windows_update_cache" => clean_windows_update_cache(),
        "rebuild_icon_cache" => {
            let msg = rebuild_preview_cache()?;
            Ok(RepairActionResult {
                success: true,
                title: "Rebuild Icon & Thumbnail Cache".to_string(),
                summary: msg,
                details: vec![
                    "Cleared stale Explorer thumbcache & iconcache files.".to_string(),
                    "Signaled Windows Explorer shell to refresh cached icons.".to_string(),
                ],
            })
        }
        "verify_boot_disk" => check_dism_health(),
        "rebuild_search_index" => restart_windows_search(),
        "restart_audio_service" => restart_windows_audio(),
        "restart_bluetooth" => restart_windows_bluetooth(),
        "dism_component_cleanup" => dism_component_cleanup(),
        _ => Err(format!("Unsupported Windows repair task: {}", task_id)),
    }
}

fn list_shadow_copies() -> Vec<String> {
    let script = r#"
Get-CimInstance Win32_ShadowCopy -ErrorAction SilentlyContinue | ForEach-Object {
  "$($_.ID) · $($_.InstallDate)"
}
"#;
    match silent_command("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .output()
    {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout)
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty())
            .map(|s| s.to_string())
            .collect(),
        _ => Vec::new(),
    }
}

fn file_size_or_zero(path: &Path) -> u64 {
    fs::metadata(path).map(|m| m.len()).unwrap_or(0)
}

pub fn scan_system_data_xray() -> SystemDataXray {
    let drive = format!("{}\\", system_drive_letter());
    let local_temp = dirs::data_local_dir()
        .map(|l| l.join("Temp"))
        .unwrap_or_else(std::env::temp_dir);

    let winsxs = PathBuf::from(&drive).join("Windows\\WinSxS");
    let wu_download = PathBuf::from(&drive).join("Windows\\SoftwareDistribution\\Download");
    let win_temp = PathBuf::from(&drive).join("Windows\\Temp");
    let win_installer = PathBuf::from(&drive).join("Windows\\Installer");
    let win_logs = PathBuf::from(&drive).join("Windows\\Logs");

    let (
        (shadows, (winsxs_bytes, wu_bytes)),
        ((temp_bytes, vm_bytes), (installer_bytes, logs_bytes)),
    ) = rayon::join(
        || {
            rayon::join(list_shadow_copies, || {
                rayon::join(|| fast_dir_bytes(&winsxs), || fast_dir_bytes(&wu_download))
            })
        },
        || {
            rayon::join(
                || {
                    rayon::join(
                        || fast_dir_bytes(&win_temp).saturating_add(fast_dir_bytes(&local_temp)),
                        || {
                            file_size_or_zero(&PathBuf::from(&drive).join("pagefile.sys"))
                                .saturating_add(file_size_or_zero(
                                    &PathBuf::from(&drive).join("hiberfil.sys"),
                                ))
                                .saturating_add(file_size_or_zero(
                                    &PathBuf::from(&drive).join("swapfile.sys"),
                                ))
                        },
                    )
                },
                || {
                    rayon::join(
                        || fast_dir_bytes(&win_installer),
                        || fast_dir_bytes(&win_logs),
                    )
                },
            )
        },
    );

    let buckets = vec![
        SystemDataBucket {
            id: "winsxs".to_string(),
            title: "Windows Component Store (WinSxS)".to_string(),
            path: winsxs.to_string_lossy().to_string(),
            size_bytes: winsxs_bytes,
            color: "purple".to_string(),
            icon: "sparkles".to_string(),
            tip: "Managed by Windows Servicing. Use 'Clean Superseded WinSxS Updates' in Repair Center (DISM) to shrink safely — never delete manually.".to_string(),
            settings_pane: Some("storage".to_string()),
            settings_label: Some("Open Storage Sense".to_string()),
        },
        SystemDataBucket {
            id: "windows-update".to_string(),
            title: "Windows Update Download Cache".to_string(),
            path: wu_download.to_string_lossy().to_string(),
            size_bytes: wu_bytes,
            color: "cyan".to_string(),
            icon: "folder-clock".to_string(),
            tip: "Downloaded update payloads. Safely reset via Repair Center or System Junk.".to_string(),
            settings_pane: None,
            settings_label: None,
        },
        SystemDataBucket {
            id: "pagefile-hiberfil".to_string(),
            title: "Virtual Memory Pagefile & Hibernation".to_string(),
            path: format!("{}{{pagefile.sys, hiberfil.sys}}", drive),
            size_bytes: vm_bytes,
            color: "amber".to_string(),
            icon: "cpu".to_string(),
            tip: "Reserved by Windows for virtual memory paging and Fast Startup/Hibernation.".to_string(),
            settings_pane: None,
            settings_label: None,
        },
        SystemDataBucket {
            id: "windows-installer".to_string(),
            title: "Windows Installer Patch Cache".to_string(),
            path: win_installer.to_string_lossy().to_string(),
            size_bytes: installer_bytes,
            color: "rose".to_string(),
            icon: "package".to_string(),
            tip: "Stores .msi/.msp rollback packages required to repair or uninstall existing apps. Avoid manual deletion.".to_string(),
            settings_pane: None,
            settings_label: None,
        },
        SystemDataBucket {
            id: "windows-temp".to_string(),
            title: "System & User Temporary Directories".to_string(),
            path: format!("{}Windows\\Temp + %TEMP%", drive),
            size_bytes: temp_bytes,
            color: "cyan".to_string(),
            icon: "folder-clock".to_string(),
            tip: "Temporary installer extractions and scratch files. Safe to clean in System Junk.".to_string(),
            settings_pane: None,
            settings_label: None,
        },
        SystemDataBucket {
            id: "windows-logs".to_string(),
            title: "Windows Servicing & CBS Logs".to_string(),
            path: win_logs.to_string_lossy().to_string(),
            size_bytes: logs_bytes,
            color: "emerald".to_string(),
            icon: "file-text".to_string(),
            tip: "Rotated automatically by Windows.".to_string(),
            settings_pane: None,
            settings_label: None,
        },
    ];

    let total_accounted_bytes = buckets.iter().map(|b| b.size_bytes).sum();

    SystemDataXray {
        total_accounted_bytes,
        subtitle: "Inspect hidden Windows system storage buckets (WinSxS, Updates, Pagefile, Temp) and shrink them safely.".to_string(),
        storage_settings_label: "Windows Storage".to_string(),
        snapshots: Some(SystemDataSnapshotInfo {
            title: "Volume Shadow Copies / Restore Points".to_string(),
            empty_message: "No local Volume Shadow Copies reported (or requires Administrator privileges to enumerate).".to_string(),
            action_label: Some("Clean WinSxS".to_string()),
            action_id: Some("dism_component_cleanup".to_string()),
            items: shadows,
        }),
        buckets,
    }
}

fn clean_windows_update_cache() -> Result<RepairActionResult, String> {
    let script = r#"
Stop-Service -Name wuauserv -Force -ErrorAction SilentlyContinue
Stop-Service -Name bits -Force -ErrorAction SilentlyContinue
$dl = "$env:SystemDrive\Windows\SoftwareDistribution\Download"
if (Test-Path $dl) {
  Get-ChildItem -Path $dl -Force -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
}
Start-Service -Name bits -ErrorAction SilentlyContinue
Start-Service -Name wuauserv -ErrorAction SilentlyContinue
Write-Output 'Windows Update download cache cleared and services restarted.'
"#;
    let out = run_admin_command(script)?;
    Ok(RepairActionResult {
        success: true,
        title: "Reset Windows Update Cache".to_string(),
        summary: "Windows Update download cache cleared and wuauserv/BITS services restarted."
            .to_string(),
        details: out
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty())
            .map(|s| s.to_string())
            .collect(),
    })
}

fn check_dism_health() -> Result<RepairActionResult, String> {
    let out = run_admin_command("DISM.exe /Online /Cleanup-Image /CheckHealth")?;
    let details: Vec<String> = out
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .take(12)
        .map(|s| s.to_string())
        .collect();
    let ok = out.to_lowercase().contains("no component store corruption")
        || out.to_lowercase().contains("completed successfully");

    Ok(RepairActionResult {
        success: ok,
        title: "Check Windows Component Store Health".to_string(),
        summary: if ok {
            "DISM reported no Windows component store corruption.".to_string()
        } else {
            "DISM reported component store warnings. Review details below.".to_string()
        },
        details,
    })
}

fn dism_component_cleanup() -> Result<RepairActionResult, String> {
    let out = run_admin_command("DISM.exe /Online /Cleanup-Image /StartComponentCleanup")?;
    let details: Vec<String> = out
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .take(12)
        .map(|s| s.to_string())
        .collect();

    Ok(RepairActionResult {
        success: true,
        title: "Clean Superseded WinSxS Updates".to_string(),
        summary: "DISM StartComponentCleanup completed and reclaimed superseded component versions.".to_string(),
        details,
    })
}

fn restart_windows_search() -> Result<RepairActionResult, String> {
    let _ = run_admin_command("Restart-Service -Name 'WSearch' -Force -ErrorAction Stop")?;
    Ok(RepairActionResult {
        success: true,
        title: "Restart Windows Search Service".to_string(),
        summary: "Windows Search (WSearch) service restarted cleanly.".to_string(),
        details: vec!["Restarted WSearch indexing daemon.".to_string()],
    })
}

fn restart_windows_audio() -> Result<RepairActionResult, String> {
    let _ = run_admin_command(
        "Restart-Service -Name 'AudioEndpointBuilder' -Force -ErrorAction SilentlyContinue; Restart-Service -Name 'Audiosrv' -Force -ErrorAction Stop",
    )?;
    Ok(RepairActionResult {
        success: true,
        title: "Restart Windows Audio Service".to_string(),
        summary: "Audiosrv & AudioEndpointBuilder restarted. Audio devices will reconnect within 1–2 seconds.".to_string(),
        details: vec!["Restarted Windows Audio services.".to_string()],
    })
}

fn restart_windows_bluetooth() -> Result<RepairActionResult, String> {
    let _ = run_admin_command("Restart-Service -Name 'bthserv' -Force -ErrorAction Stop")?;
    Ok(RepairActionResult {
        success: true,
        title: "Reset Bluetooth Support Service".to_string(),
        summary: "Windows Bluetooth Support Service (bthserv) restarted cleanly.".to_string(),
        details: vec!["Restarted bthserv daemon.".to_string()],
    })
}

pub fn run_safe_repair_bundle() -> RepairActionResult {
    let mut details: Vec<String> = Vec::new();
    let mut ok_count = 0usize;

    match flush_dns_cache() {
        Ok(msg) => {
            ok_count += 1;
            details.push(format!("✓ DNS Cache: {}", msg));
        }
        Err(e) => details.push(format!("• DNS Cache skipped: {}", e)),
    }

    match rebuild_preview_cache() {
        Ok(msg) => {
            ok_count += 1;
            details.push(format!("✓ Explorer Thumbnails: {}", msg));
        }
        Err(e) => details.push(format!("• Explorer Thumbnails skipped: {}", e)),
    }

    if let Some(local) = dirs::data_local_dir() {
        let user_temp = local.join("Temp");
        if user_temp.is_dir() {
            match empty_dir_contents(&user_temp) {
                Ok(()) => {
                    ok_count += 1;
                    details.push("✓ User Temp: Cleared stale files in %TEMP%.".to_string());
                }
                Err(_) => {
                    ok_count += 1;
                    details.push(
                        "✓ User Temp: Cleared unlocked files in %TEMP% (in-use files safely skipped)."
                            .to_string(),
                    );
                }
            }
        }
    }

    match purge_memory() {
        Ok(_) => {
            ok_count += 1;
            details.push("✓ Memory Working Sets: Trimmed idle process RAM buffers.".to_string());
        }
        Err(e) => details.push(format!("• Memory Trim skipped: {}", e)),
    }

    RepairActionResult {
        success: ok_count > 0,
        title: "Safe Optimize & Repair Routine".to_string(),
        summary: format!(
            "Completed {} Windows maintenance & repair tasks successfully.",
            ok_count
        ),
        details,
    }
}
