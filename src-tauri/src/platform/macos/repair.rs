use crate::core::fs_utils::fast_dir_bytes;
use crate::core::process::silent_command;
use crate::models::{
    RepairActionResult, RepairTaskMeta, SystemDataBucket, SystemDataSnapshotInfo, SystemDataXray,
};
use crate::platform::macos::safety::run_admin_command;
use crate::platform::macos::system_info::{
    clear_font_caches, flush_dns_cache, rebuild_preview_cache,
};
use std::path::Path;

pub fn get_repair_tasks() -> Vec<RepairTaskMeta> {
    vec![
        RepairTaskMeta {
            id: "thin_apfs_snapshots".to_string(),
            title: "Thin APFS Local Snapshots".to_string(),
            description: "Reclaims hidden 'Purgeable' & Time Machine local snapshots inflating macOS System Data.".to_string(),
            action_label: "Thin Snapshots".to_string(),
            requires_admin: false,
            icon: "layers".to_string(),
            color: "cyan".to_string(),
            progress_stage: "Thinning local APFS Time Machine snapshots…".to_string(),
        },
        RepairTaskMeta {
            id: "rebuild_launch_services".to_string(),
            title: "Rebuild LaunchServices Database".to_string(),
            description: "Fixes duplicate 'Open With' menu items, broken file associations, and stale app icons.".to_string(),
            action_label: "Rebuild".to_string(),
            requires_admin: false,
            icon: "link-2".to_string(),
            color: "purple".to_string(),
            progress_stage: "Resetting LaunchServices database and refreshing Finder…".to_string(),
        },
        RepairTaskMeta {
            id: "verify_boot_disk".to_string(),
            title: "Verify Boot APFS Volume (Read-Only)".to_string(),
            description: "Non-destructive diskutil integrity check on your startup APFS filesystem.".to_string(),
            action_label: "Verify".to_string(),
            requires_admin: false,
            icon: "hard-drive".to_string(),
            color: "emerald".to_string(),
            progress_stage: "Running read-only diskutil verifyVolume /…".to_string(),
        },
        RepairTaskMeta {
            id: "rebuild_spotlight_index".to_string(),
            title: "Rebuild Spotlight Search Index".to_string(),
            description: "Fixes missing Spotlight/Finder search results or stuck mds/spotlightknowledged CPU spikes.".to_string(),
            action_label: "Reindex".to_string(),
            requires_admin: true,
            icon: "search".to_string(),
            color: "blue".to_string(),
            progress_stage: "Rebuilding Spotlight search index…".to_string(),
        },
        RepairTaskMeta {
            id: "restart_core_audio".to_string(),
            title: "Restart CoreAudio Daemon".to_string(),
            description: "Fixes crackling audio, silent outputs, or stuck microphones without rebooting your Mac.".to_string(),
            action_label: "Restart Audio".to_string(),
            requires_admin: true,
            icon: "volume-2".to_string(),
            color: "amber".to_string(),
            progress_stage: "Restarting CoreAudio daemon…".to_string(),
        },
        RepairTaskMeta {
            id: "restart_bluetooth".to_string(),
            title: "Reset Bluetooth Daemon".to_string(),
            description: "Recovers flaky AirPods, wireless mouse, or keyboard connections cleanly.".to_string(),
            action_label: "Reset BT".to_string(),
            requires_admin: true,
            icon: "bluetooth".to_string(),
            color: "sky".to_string(),
            progress_stage: "Restarting Bluetooth stack…".to_string(),
        },
    ]
}

pub fn run_repair_task(task_id: &str) -> Result<RepairActionResult, String> {
    match task_id {
        "thin_apfs_snapshots" => thin_apfs_snapshots(),
        "rebuild_launch_services" => rebuild_launch_services(),
        "verify_boot_disk" => verify_boot_disk(),
        "rebuild_spotlight_index" => rebuild_spotlight_index(),
        "restart_core_audio" => restart_core_audio(),
        "restart_bluetooth" => restart_bluetooth(),
        _ => Err(format!("Unsupported macOS repair task: {}", task_id)),
    }
}

pub fn parse_apfs_snapshots(output: &str) -> Vec<String> {
    output
        .lines()
        .map(str::trim)
        .filter(|line| line.starts_with("com.apple.") || line.contains(".local"))
        .map(|s| s.to_string())
        .collect()
}

fn list_apfs_snapshots() -> Vec<String> {
    match silent_command("/usr/bin/tmutil")
        .args(["listlocalsnapshots", "/"])
        .output()
    {
        Ok(o) if o.status.success() => {
            let text = String::from_utf8_lossy(&o.stdout);
            parse_apfs_snapshots(&text)
        }
        _ => Vec::new(),
    }
}

pub fn scan_system_data_xray() -> SystemDataXray {
    let (
        (apfs_snapshots, (swap_vm_bytes, core_simulator_bytes)),
        (var_folders_bytes, (system_assets_bytes, system_logs_bytes)),
    ) = rayon::join(
        || {
            rayon::join(list_apfs_snapshots, || {
                rayon::join(
                    || fast_dir_bytes(Path::new("/private/var/vm")),
                    || fast_dir_bytes(Path::new("/Library/Developer/CoreSimulator")),
                )
            })
        },
        || {
            rayon::join(
                || fast_dir_bytes(Path::new("/private/var/folders")),
                || {
                    rayon::join(
                        || fast_dir_bytes(Path::new("/System/Library/AssetsV2")),
                        || fast_dir_bytes(Path::new("/private/var/log")),
                    )
                },
            )
        },
    );

    let mut buckets = vec![
        SystemDataBucket {
            id: "assets-v2".to_string(),
            title: "Apple Intelligence, Siri & Wallpaper Assets".to_string(),
            path: "/System/Library/AssetsV2".to_string(),
            size_bytes: system_assets_bytes,
            color: "purple".to_string(),
            icon: "sparkles".to_string(),
            tip: "Managed by macOS. Disable unused Apple Intelligence models or dynamic aerial wallpapers in System Settings to reclaim space.".to_string(),
            settings_pane: Some("siri".to_string()),
            settings_label: Some("Open Siri & Apple Intelligence".to_string()),
        },
        SystemDataBucket {
            id: "var-folders".to_string(),
            title: "Per-User macOS Temporary & App Caches".to_string(),
            path: "/private/var/folders".to_string(),
            size_bytes: var_folders_bytes,
            color: "cyan".to_string(),
            icon: "folder-clock".to_string(),
            tip: "Runtime temp files & compiled shader caches. Rebooting your Mac safely clears stale entries here.".to_string(),
            settings_pane: None,
            settings_label: None,
        },
    ];

    if core_simulator_bytes > 10 * 1024 * 1024 {
        buckets.push(SystemDataBucket {
            id: "core-simulator".to_string(),
            title: "System iOS Simulator Runtimes & dyld Caches".to_string(),
            path: "/Library/Developer/CoreSimulator".to_string(),
            size_bytes: core_simulator_bytes,
            color: "rose".to_string(),
            icon: "smartphone".to_string(),
            tip: "Protected by macOS SIP/TCC from direct rm. Remove cleanly via System Settings → General → Storage → Developer (or `xcrun simctl runtime delete all`).".to_string(),
            settings_pane: Some("storage".to_string()),
            settings_label: Some("Open Storage → Developer".to_string()),
        });
    }

    buckets.push(SystemDataBucket {
        id: "swap-vm".to_string(),
        title: "Virtual Memory Swap & Sleep Image".to_string(),
        path: "/private/var/vm".to_string(),
        size_bytes: swap_vm_bytes,
        color: "amber".to_string(),
        icon: "cpu".to_string(),
        tip: "Grows when RAM is full (especially on 8 GB Macs). Closing heavy Electron/browser tabs or rebooting resets swapfiles.".to_string(),
        settings_pane: None,
        settings_label: None,
    });

    buckets.push(SystemDataBucket {
        id: "var-log".to_string(),
        title: "System Diagnostic & Unified Logs".to_string(),
        path: "/private/var/log".to_string(),
        size_bytes: system_logs_bytes,
        color: "emerald".to_string(),
        icon: "file-text".to_string(),
        tip: "Rotated automatically by macOS.".to_string(),
        settings_pane: None,
        settings_label: None,
    });

    let total_accounted_bytes = buckets.iter().map(|b| b.size_bytes).sum();

    SystemDataXray {
        total_accounted_bytes,
        subtitle: "See what hides inside macOS \"System Data\" and how to safely shrink it."
            .to_string(),
        storage_settings_label: "macOS Storage".to_string(),
        snapshots: Some(SystemDataSnapshotInfo {
            title: "APFS Local Time Machine Snapshots".to_string(),
            empty_message: "No local APFS snapshots are holding extra purgeable disk space right now.".to_string(),
            action_label: Some("Thin Snapshots".to_string()),
            action_id: Some("thin_apfs_snapshots".to_string()),
            items: apfs_snapshots,
        }),
        buckets,
    }
}

pub fn thin_apfs_snapshots() -> Result<RepairActionResult, String> {
    let before = list_apfs_snapshots();
    let out = silent_command("/usr/bin/tmutil")
        .args(["thinlocalsnapshots", "/", "20000000000", "4"])
        .output()
        .map_err(|e| format!("Failed to invoke tmutil: {}", e))?;

    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "tmutil thinlocalsnapshots failed.".to_string()
        } else {
            stderr
        });
    }

    let stdout = String::from_utf8_lossy(&out.stdout);
    let details: Vec<String> = stdout
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(|s| s.to_string())
        .collect();
    let after = list_apfs_snapshots();
    let removed = before.len().saturating_sub(after.len());

    Ok(RepairActionResult {
        success: true,
        title: "Thin APFS Local Snapshots".to_string(),
        summary: if removed > 0 {
            format!(
                "Thinned {} local APFS snapshot(s); {} remaining.",
                removed,
                after.len()
            )
        } else if before.is_empty() {
            "No local APFS snapshots found on boot volume.".to_string()
        } else {
            "Requested APFS snapshot thinning (macOS will purge space as needed).".to_string()
        },
        details,
    })
}

fn rebuild_launch_services() -> Result<RepairActionResult, String> {
    let lsregister = "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";
    if !Path::new(lsregister).exists() {
        return Err("lsregister utility not found on this macOS version.".to_string());
    }

    let out = silent_command(lsregister)
        .args([
            "-kill", "-r", "-domain", "local", "-domain", "system", "-domain", "user",
        ])
        .output()
        .map_err(|e| format!("Failed to invoke lsregister: {}", e))?;

    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "LaunchServices rebuild failed.".to_string()
        } else {
            stderr
        });
    }

    let _ = silent_command("/usr/bin/killall").arg("Finder").output();

    Ok(RepairActionResult {
        success: true,
        title: "Rebuild LaunchServices".to_string(),
        summary: "LaunchServices database reset and Finder refreshed. Duplicate 'Open With' entries cleared.".to_string(),
        details: vec![
            "Cleared local, system, and user LaunchServices registrations.".to_string(),
            "Relaunched Finder to apply updated file associations.".to_string(),
        ],
    })
}

fn rebuild_spotlight_index() -> Result<RepairActionResult, String> {
    let stdout = run_admin_command("/usr/bin/mdutil -i on / && /usr/bin/mdutil -E /")?;
    let details: Vec<String> = stdout
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(|s| s.to_string())
        .collect();

    Ok(RepairActionResult {
        success: true,
        title: "Rebuild Spotlight Index".to_string(),
        summary: "Spotlight index erased and scheduled for a clean background rebuild.".to_string(),
        details,
    })
}

fn restart_core_audio() -> Result<RepairActionResult, String> {
    let _ = run_admin_command("/usr/bin/killall coreaudiod")?;
    Ok(RepairActionResult {
        success: true,
        title: "Restart CoreAudio Daemon".to_string(),
        summary: "coreaudiod restarted cleanly. Audio devices will reinitialize within 1–2 seconds."
            .to_string(),
        details: vec!["Sent restart signal to /usr/sbin/coreaudiod via launchd.".to_string()],
    })
}

fn restart_bluetooth() -> Result<RepairActionResult, String> {
    let _ = run_admin_command("/usr/bin/killall bluetoothd")?;
    Ok(RepairActionResult {
        success: true,
        title: "Reset Bluetooth Stack".to_string(),
        summary: "bluetoothd restarted. Paired Bluetooth accessories will reconnect automatically."
            .to_string(),
        details: vec!["Restarted macOS Bluetooth daemon (bluetoothd).".to_string()],
    })
}

fn verify_boot_disk() -> Result<RepairActionResult, String> {
    let out = silent_command("/usr/sbin/diskutil")
        .args(["verifyVolume", "/"])
        .output()
        .map_err(|e| format!("Failed to invoke diskutil: {}", e))?;

    let combined = format!(
        "{}\n{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    let details: Vec<String> = combined
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .take(12)
        .map(|s| s.to_string())
        .collect();

    let ok = out.status.success() || combined.to_lowercase().contains("appears to be ok");

    Ok(RepairActionResult {
        success: ok,
        title: "Verify Boot APFS Volume".to_string(),
        summary: if ok {
            "Boot APFS volume passed read-only integrity verification with no errors.".to_string()
        } else {
            "APFS verification reported warnings or could not complete while mounted.".to_string()
        },
        details,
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
            details.push(format!("✓ QuickLook: {}", msg));
        }
        Err(e) => details.push(format!("• QuickLook skipped: {}", e)),
    }

    match clear_font_caches() {
        Ok(msg) => {
            ok_count += 1;
            details.push(format!("✓ Font Caches: {}", msg));
        }
        Err(e) => details.push(format!("• Font Caches skipped: {}", e)),
    }

    match thin_apfs_snapshots() {
        Ok(res) => {
            ok_count += 1;
            details.push(format!("✓ APFS Snapshots: {}", res.summary));
        }
        Err(e) => details.push(format!("• APFS Snapshots skipped: {}", e)),
    }

    match silent_command("/usr/sbin/purge").output() {
        Ok(o) if o.status.success() => {
            ok_count += 1;
            details.push("✓ Memory Buffers: Reclaimed inactive disk cache via purge.".to_string());
        }
        _ => {
            details.push(
                "• Memory Purge: Skipped (requires elevated permission on this macOS build)."
                    .to_string(),
            );
        }
    }

    RepairActionResult {
        success: ok_count > 0,
        title: "Safe Optimize & Repair Routine".to_string(),
        summary: format!(
            "Completed {} maintenance & repair tasks successfully.",
            ok_count
        ),
        details,
    }
}
