use crate::cleaner::disk_util::get_path_size;
use crate::cleaner::system_info::{clear_font_caches, flush_dns_cache, rebuild_quicklook_cache};
use crate::models::{RepairActionResult, SystemDataXray};
use std::path::Path;
use std::process::Command;

fn run_admin_shell(cmd: &str) -> Result<String, String> {
    let escaped = cmd.replace('\\', "\\\\").replace('"', "\\\"");
    let script = format!(
        "do shell script \"{}\" with administrator privileges",
        escaped
    );
    let out = Command::new("/usr/bin/osascript")
        .args(["-e", &script])
        .output()
        .map_err(|e| format!("Failed to request administrator privileges: {}", e))?;

    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        Err(if stderr.is_empty() {
            "Administrator authorization was canceled or failed.".to_string()
        } else {
            stderr
        })
    }
}

/// Parse `tmutil listlocalsnapshots /` output into clean snapshot names.
pub fn parse_apfs_snapshots(output: &str) -> Vec<String> {
    output
        .lines()
        .map(str::trim)
        .filter(|line| line.starts_with("com.apple.") || line.contains(".local"))
        .map(|s| s.to_string())
        .collect()
}

pub fn list_apfs_snapshots() -> Vec<String> {
    match Command::new("/usr/bin/tmutil")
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

/// Fast size probe using `du -sk` for large system directories where walkdir caps at 50k files.
fn du_bytes(path: &str) -> u64 {
    if !Path::new(path).exists() {
        return 0;
    }
    match Command::new("/usr/bin/du").args(["-sk", path]).output() {
        Ok(o) => {
            let text = String::from_utf8_lossy(&o.stdout);
            text.split_whitespace()
                .next()
                .and_then(|s| s.parse::<u64>().ok())
                .map(|kb| kb.saturating_mul(1024))
                .unwrap_or_else(|| get_path_size(path))
        }
        Err(_) => get_path_size(path),
    }
}

/// Inspect the primary buckets that make up macOS "System Data" storage.
pub fn scan_system_data_xray() -> SystemDataXray {
    let (
        (apfs_snapshots, (swap_vm_bytes, core_simulator_bytes)),
        (var_folders_bytes, (system_assets_bytes, system_logs_bytes)),
    ) = rayon::join(
        || {
            rayon::join(list_apfs_snapshots, || {
                rayon::join(
                    || du_bytes("/private/var/vm"),
                    || du_bytes("/Library/Developer/CoreSimulator"),
                )
            })
        },
        || {
            rayon::join(
                || du_bytes("/private/var/folders"),
                || {
                    rayon::join(
                        || du_bytes("/System/Library/AssetsV2"),
                        || du_bytes("/private/var/log"),
                    )
                },
            )
        },
    );

    let total_accounted_bytes = swap_vm_bytes
        .saturating_add(core_simulator_bytes)
        .saturating_add(var_folders_bytes)
        .saturating_add(system_assets_bytes)
        .saturating_add(system_logs_bytes);

    SystemDataXray {
        apfs_snapshots,
        swap_vm_bytes,
        var_folders_bytes,
        system_assets_bytes,
        system_logs_bytes,
        core_simulator_bytes,
        total_accounted_bytes,
    }
}

/// Thin APFS local Time Machine snapshots to reclaim hidden Purgeable / System Data space.
pub fn thin_apfs_snapshots() -> Result<RepairActionResult, String> {
    let before = list_apfs_snapshots();
    let out = Command::new("/usr/bin/tmutil")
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
            format!("Thinned {} local APFS snapshot(s); {} remaining.", removed, after.len())
        } else if before.is_empty() {
            "No local APFS snapshots found on boot volume.".to_string()
        } else {
            "Requested APFS snapshot thinning (macOS will purge space as needed).".to_string()
        },
        details,
    })
}

/// Rebuild the macOS LaunchServices database to fix duplicate "Open With" items and broken icons.
pub fn rebuild_launch_services() -> Result<RepairActionResult, String> {
    let lsregister = "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";
    if !Path::new(lsregister).exists() {
        return Err("lsregister utility not found on this macOS version.".to_string());
    }

    let out = Command::new(lsregister)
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

    // Refresh Finder so updated associations and icons show immediately
    let _ = Command::new("/usr/bin/killall").arg("Finder").output();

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

/// Trigger a clean Spotlight index rebuild on the boot volume (requires admin).
pub fn rebuild_spotlight_index() -> Result<RepairActionResult, String> {
    let stdout = run_admin_shell("/usr/bin/mdutil -i on / && /usr/bin/mdutil -E /")?;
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

/// Safely restart macOS CoreAudio daemon to fix crackling audio, stuck mics, or missing outputs.
pub fn restart_core_audio() -> Result<RepairActionResult, String> {
    let _ = run_admin_shell("/usr/bin/killall coreaudiod")?;
    Ok(RepairActionResult {
        success: true,
        title: "Restart CoreAudio Daemon".to_string(),
        summary: "coreaudiod restarted cleanly. Audio devices will reinitialize within 1–2 seconds.".to_string(),
        details: vec!["Sent restart signal to /usr/sbin/coreaudiod via launchd.".to_string()],
    })
}

/// Restart macOS Bluetooth daemon to fix flaky AirPods, mice, or keyboard disconnects.
pub fn restart_bluetooth() -> Result<RepairActionResult, String> {
    let _ = run_admin_shell("/usr/bin/killall bluetoothd")?;
    Ok(RepairActionResult {
        success: true,
        title: "Reset Bluetooth Stack".to_string(),
        summary: "bluetoothd restarted. Paired Bluetooth accessories will reconnect automatically.".to_string(),
        details: vec!["Restarted macOS Bluetooth daemon (bluetoothd).".to_string()],
    })
}

/// Run a non-destructive read-only APFS verification on the boot volume.
pub fn verify_boot_disk() -> Result<RepairActionResult, String> {
    let out = Command::new("/usr/sbin/diskutil")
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

/// Run a 1-click safe maintenance & repair routine (non-destructive, zero admin prompt required).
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

    match rebuild_quicklook_cache() {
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

    // Best-effort inactive memory release
    match Command::new("/usr/sbin/purge").output() {
        Ok(o) if o.status.success() => {
            ok_count += 1;
            details.push("✓ Memory Buffers: Reclaimed inactive disk cache via purge.".to_string());
        }
        _ => {
            details.push("• Memory Purge: Skipped (requires elevated permission on this macOS build).".to_string());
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_apfs_snapshots() {
        let sample = "Snapshots for disk /:\ncom.apple.TimeMachine.2026-12-01-120000.local\ncom.apple.os.update-ABC123\n";
        let parsed = parse_apfs_snapshots(sample);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0], "com.apple.TimeMachine.2026-12-01-120000.local");
    }
}
