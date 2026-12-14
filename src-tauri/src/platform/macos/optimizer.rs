use crate::core::fs_utils::get_path_size;
use crate::core::process::silent_command;
use crate::core::system_monitor::{get_disk_stats, get_system_monitor};
use crate::models::{
    BatteryHealth, BottleneckIssue, LightweightTweaksState, OptimizationReport, PowerAssertionInfo,
    RosettaAppInfo, ShellBottleneck, ShellProfileReport, TweakItem,
};
use crate::platform::macos::plist::{extract_plist_string_from_xml, read_plist_as_xml};
use crate::platform::macos::safety::run_admin_command;
use crate::platform::macos::startup::{
    scan_background_extensions, scan_background_services, scan_startup_items,
};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

fn read_default_str(domain: &str, key: &str) -> Option<String> {
    let out = silent_command("/usr/bin/defaults")
        .args(["read", domain, key])
        .output()
        .ok()?;
    if out.status.success() {
        Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        None
    }
}

fn read_default_bool(domain: &str, key: &str, default_val: bool) -> bool {
    match read_default_str(domain, key).as_deref() {
        Some("1") | Some("true") | Some("YES") => true,
        Some("0") | Some("false") | Some("NO") => false,
        _ => default_val,
    }
}

fn read_pmset_powernap() -> bool {
    let out = match silent_command("/usr/bin/pmset")
        .args(["-g", "custom"])
        .output()
    {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).to_string(),
        _ => return false,
    };

    for raw_line in out.lines() {
        let parts: Vec<&str> = raw_line.split_whitespace().collect();
        if parts.len() >= 2 && parts[0] == "powernap" && parts[1] == "1" {
            return true;
        }
    }
    false
}

pub fn get_lightweight_tweaks_state(partial_notice: Option<String>) -> LightweightTweaksState {
    let reduce_motion = read_default_bool("com.apple.universalaccess", "reduceMotion", false);
    let reduce_transparency =
        read_default_bool("com.apple.universalaccess", "reduceTransparency", false);
    let window_anim_enabled = read_default_bool(
        "NSGlobalDomain",
        "NSAutomaticWindowAnimationsEnabled",
        true,
    );
    let disable_window_animations = !window_anim_enabled;
    let dock_delay =
        read_default_str("com.apple.dock", "autohide-delay").and_then(|s| s.parse::<f64>().ok());
    let instant_dock = dock_delay.map(|v| v <= 0.05).unwrap_or(false);
    let power_nap_enabled = read_pmset_powernap();

    let items = vec![
        TweakItem {
            id: "reduce_transparency".to_string(),
            label: "Reduce Transparency".to_string(),
            description: "Replaces frosted blur layers with solid surfaces to cut WindowServer CPU & GPU load.".to_string(),
            enabled: reduce_transparency,
            requires_admin: false,
            included_in_preset: true,
        },
        TweakItem {
            id: "reduce_motion".to_string(),
            label: "Reduce Motion".to_string(),
            description: "Replaces heavy Space switching and zoom animations with fast cross-fades.".to_string(),
            enabled: reduce_motion,
            requires_admin: false,
            included_in_preset: true,
        },
        TweakItem {
            id: "disable_window_animations".to_string(),
            label: "Disable Window Open/Resize Animations".to_string(),
            description: "Makes native macOS windows open and resize instantaneously.".to_string(),
            enabled: disable_window_animations,
            requires_admin: false,
            included_in_preset: true,
        },
        TweakItem {
            id: "instant_dock".to_string(),
            label: "Instant Auto-Hide Dock & Exposé".to_string(),
            description: "Removes Dock auto-hide delay (0s) and speeds up Mission Control transitions.".to_string(),
            enabled: instant_dock,
            requires_admin: false,
            included_in_preset: true,
        },
        TweakItem {
            id: "power_nap_off".to_string(),
            label: "Disable Power Nap (Battery Saver)".to_string(),
            description: "Prevents silent background wakeups during sleep to preserve battery health.".to_string(),
            enabled: !power_nap_enabled,
            requires_admin: true,
            included_in_preset: false,
        },
    ];

    let preset_active =
        reduce_motion && reduce_transparency && disable_window_animations && instant_dock;

    LightweightTweaksState {
        items,
        preset_active,
        partial_notice,
    }
}

fn run_defaults_write(domain: &str, key: &str, val_type: &str, val: &str) -> Result<(), String> {
    let out = silent_command("/usr/bin/defaults")
        .args(["write", domain, key, val_type, val])
        .output()
        .map_err(|e| format!("Failed to invoke defaults: {}", e))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            format!("defaults write {} {} failed", domain, key)
        } else {
            stderr
        });
    }
    Ok(())
}

fn run_defaults_delete(domain: &str, key: &str) {
    let _ = silent_command("/usr/bin/defaults")
        .args(["delete", domain, key])
        .output();
}

pub fn apply_lightweight_tweak(
    tweak_id: &str,
    enable: bool,
) -> Result<LightweightTweaksState, String> {
    match tweak_id {
        "reduce_motion" => {
            run_defaults_write(
                "com.apple.universalaccess",
                "reduceMotion",
                "-bool",
                if enable { "true" } else { "false" },
            )
            .map_err(|_| {
                "TCC_UNIVERSALACCESS: macOS protects Reduce Motion in com.apple.universalaccess. Grant Full Disk Access to Sikat Cleaner or toggle it directly in System Settings → Accessibility → Display.".to_string()
            })?;
            let _ = silent_command("/usr/bin/killall").arg("Dock").output();
        }
        "reduce_transparency" => {
            run_defaults_write(
                "com.apple.universalaccess",
                "reduceTransparency",
                "-bool",
                if enable { "true" } else { "false" },
            )
            .map_err(|_| {
                "TCC_UNIVERSALACCESS: macOS protects Reduce Transparency in com.apple.universalaccess. Grant Full Disk Access to Sikat Cleaner or toggle it directly in System Settings → Accessibility → Display.".to_string()
            })?;
            let _ = silent_command("/usr/bin/killall").arg("Dock").output();
        }
        "disable_window_animations" => {
            run_defaults_write(
                "NSGlobalDomain",
                "NSAutomaticWindowAnimationsEnabled",
                "-bool",
                if enable { "false" } else { "true" },
            )?;
            if enable {
                let _ = run_defaults_write("NSGlobalDomain", "NSWindowResizeTime", "-float", "0.001");
            } else {
                run_defaults_delete("NSGlobalDomain", "NSWindowResizeTime");
            }
        }
        "instant_dock" => {
            if enable {
                run_defaults_write("com.apple.dock", "autohide-delay", "-float", "0")?;
                run_defaults_write(
                    "com.apple.dock",
                    "autohide-time-modifier",
                    "-float",
                    "0.15",
                )?;
                let _ = run_defaults_write(
                    "com.apple.dock",
                    "expose-animation-duration",
                    "-float",
                    "0.1",
                );
            } else {
                run_defaults_delete("com.apple.dock", "autohide-delay");
                run_defaults_delete("com.apple.dock", "autohide-time-modifier");
                run_defaults_delete("com.apple.dock", "expose-animation-duration");
            }
            let _ = silent_command("/usr/bin/killall").arg("Dock").output();
        }
        "power_nap_off" => {
            let val = if enable { "0" } else { "1" };
            run_admin_command(&format!("/usr/bin/pmset -a powernap {}", val))?;
        }
        _ => return Err(format!("Unknown tweak identifier: {}", tweak_id)),
    }

    Ok(get_lightweight_tweaks_state(None))
}

pub fn apply_lightweight_preset(enable_all: bool) -> Result<LightweightTweaksState, String> {
    if enable_all {
        run_defaults_write(
            "NSGlobalDomain",
            "NSAutomaticWindowAnimationsEnabled",
            "-bool",
            "false",
        )?;
        let _ = run_defaults_write("NSGlobalDomain", "NSWindowResizeTime", "-float", "0.001");
        run_defaults_write("com.apple.dock", "autohide-delay", "-float", "0")?;
        run_defaults_write("com.apple.dock", "autohide-time-modifier", "-float", "0.15")?;
        let _ = run_defaults_write(
            "com.apple.dock",
            "expose-animation-duration",
            "-float",
            "0.1",
        );

        let _ = run_defaults_write("com.apple.universalaccess", "reduceMotion", "-bool", "true");
        let _ = run_defaults_write(
            "com.apple.universalaccess",
            "reduceTransparency",
            "-bool",
            "true",
        );
    } else {
        run_defaults_write(
            "NSGlobalDomain",
            "NSAutomaticWindowAnimationsEnabled",
            "-bool",
            "true",
        )?;
        run_defaults_delete("NSGlobalDomain", "NSWindowResizeTime");
        run_defaults_delete("com.apple.dock", "autohide-delay");
        run_defaults_delete("com.apple.dock", "autohide-time-modifier");
        run_defaults_delete("com.apple.dock", "expose-animation-duration");

        let _ = run_defaults_write("com.apple.universalaccess", "reduceMotion", "-bool", "false");
        let _ = run_defaults_write(
            "com.apple.universalaccess",
            "reduceTransparency",
            "-bool",
            "false",
        );
    }

    let _ = silent_command("/usr/bin/killall").arg("Dock").output();
    let state = get_lightweight_tweaks_state(None);
    let partial_notice = if enable_all && !state.preset_active {
        Some("TCC_UNIVERSALACCESS: macOS protected com.apple.universalaccess from direct modification. Window & Dock tweaks are active; toggle Reduce Motion & Transparency in System Settings → Accessibility → Display.".to_string())
    } else {
        None
    };

    Ok(LightweightTweaksState {
        partial_notice,
        ..state
    })
}

fn read_battery_health() -> Option<BatteryHealth> {
    let batt_out = silent_command("/usr/bin/pmset")
        .args(["-g", "batt"])
        .output()
        .ok()?;
    let batt_text = String::from_utf8_lossy(&batt_out.stdout);
    if !batt_text.contains("InternalBattery") {
        return None;
    }

    let power_source = if batt_text.contains("AC Power") {
        "AC Power".to_string()
    } else {
        "Battery".to_string()
    };

    let charge_pct = batt_text.lines().find_map(|line| {
        if line.contains("InternalBattery") {
            line.split_whitespace().find_map(|tok| {
                tok.trim_end_matches(';')
                    .strip_suffix('%')
                    .and_then(|n| n.parse::<u32>().ok())
            })
        } else {
            None
        }
    });

    let prof_out = silent_command("/usr/sbin/system_profiler")
        .arg("SPPowerDataType")
        .output()
        .ok();

    let mut cycle_count: Option<u32> = None;
    let mut max_capacity_pct: Option<u32> = None;
    let mut condition = "Normal".to_string();

    if let Some(o) = prof_out {
        if o.status.success() {
            let text = String::from_utf8_lossy(&o.stdout);
            for raw_line in text.lines() {
                let line = raw_line.trim();
                if let Some(val) = line.strip_prefix("Cycle Count:") {
                    cycle_count = val.trim().parse::<u32>().ok();
                } else if let Some(val) = line.strip_prefix("Maximum Capacity:") {
                    max_capacity_pct = val.trim().trim_end_matches('%').parse::<u32>().ok();
                } else if let Some(val) = line.strip_prefix("Condition:") {
                    condition = val.trim().to_string();
                }
            }
        }
    }

    Some(BatteryHealth {
        cycle_count,
        max_capacity_pct,
        condition,
        charge_pct,
        power_source,
    })
}

fn read_power_assertions() -> Vec<PowerAssertionInfo> {
    let out = match silent_command("/usr/bin/pmset")
        .args(["-g", "assertions"])
        .output()
    {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).to_string(),
        _ => return Vec::new(),
    };

    let mut results = Vec::new();
    let mut seen = HashSet::new();

    for raw_line in out.lines() {
        let line = raw_line.trim();
        if !line.starts_with("pid ") {
            continue;
        }
        let Some((pid_part, rest)) = line.split_once("):") else {
            continue;
        };
        let Some((pid_str, proc_name)) = pid_part
            .strip_prefix("pid ")
            .and_then(|s| s.split_once('('))
        else {
            continue;
        };
        let Ok(pid) = pid_str.trim().parse::<u32>() else {
            continue;
        };
        let process_name = proc_name.trim().to_string();

        let assertion_type = if rest.contains("NoDisplaySleepAssertion")
            || rest.contains("PreventUserIdleDisplaySleep")
        {
            "PreventDisplaySleep"
        } else if rest.contains("PreventUserIdleSystemSleep")
            || rest.contains("NoIdleSleepAssertion")
        {
            "PreventSystemSleep"
        } else {
            continue;
        };

        if process_name == "powerd" {
            continue;
        }

        let reason = rest
            .split_once("named:")
            .map(|(_, r)| r.trim().trim_matches('"').to_string())
            .unwrap_or_else(|| "Active sleep assertion".to_string());

        let dedup_key = format!("{}:{}:{}", pid, assertion_type, reason);
        if seen.insert(dedup_key) {
            results.push(PowerAssertionInfo {
                pid,
                process_name,
                assertion_type: assertion_type.to_string(),
                reason,
            });
        }
    }

    results
}

/// Fast native Mach-O header check: returns `true` iff the binary is x86_64-only
/// (no arm64 slice), avoiding spawning `/usr/bin/lipo` for every app.
fn is_x86_64_only_macho(exec_path: &Path) -> bool {
    use std::io::Read;
    let Ok(mut file) = fs::File::open(exec_path) else {
        return false;
    };
    let mut header = [0u8; 256];
    let Ok(n) = file.read(&mut header) else {
        return false;
    };
    if n < 8 {
        return false;
    }

    const MH_MAGIC_64: u32 = 0xfeed_facf;
    const MH_CIGAM_64: u32 = 0xcffa_edfe;
    const FAT_MAGIC: u32 = 0xcafe_babe;
    const FAT_CIGAM: u32 = 0xbeba_feca;
    const FAT_MAGIC_64: u32 = 0xcafe_babf;
    const FAT_CIGAM_64: u32 = 0xbfba_feca;
    const CPU_TYPE_X86_64: u32 = 0x0100_0007;
    const CPU_TYPE_ARM64: u32 = 0x0100_000c;

    let magic_be = u32::from_be_bytes([header[0], header[1], header[2], header[3]]);
    let magic_le = u32::from_le_bytes([header[0], header[1], header[2], header[3]]);

    if magic_le == MH_MAGIC_64 {
        let cputype = u32::from_le_bytes([header[4], header[5], header[6], header[7]]);
        return cputype == CPU_TYPE_X86_64;
    }
    if magic_be == MH_MAGIC_64 || magic_le == MH_CIGAM_64 {
        let cputype = u32::from_be_bytes([header[4], header[5], header[6], header[7]]);
        return cputype == CPU_TYPE_X86_64;
    }

    // Fat (Universal) binary — header is always big-endian
    if magic_be == FAT_MAGIC || magic_le == FAT_CIGAM || magic_be == FAT_MAGIC_64 || magic_le == FAT_CIGAM_64 {
        let is_fat64 = magic_be == FAT_MAGIC_64 || magic_le == FAT_CIGAM_64;
        let stride = if is_fat64 { 32 } else { 20 };
        let nfat = u32::from_be_bytes([header[4], header[5], header[6], header[7]]) as usize;
        if nfat == 0 || nfat > 8 {
            return false;
        }
        let mut has_x86_64 = false;
        let mut has_arm64 = false;
        for i in 0..nfat {
            let off = 8 + i * stride;
            if off + 4 > n {
                break;
            }
            let cputype = u32::from_be_bytes([header[off], header[off + 1], header[off + 2], header[off + 3]]);
            if cputype == CPU_TYPE_X86_64 {
                has_x86_64 = true;
            } else if cputype == CPU_TYPE_ARM64 {
                has_arm64 = true;
            }
        }
        return has_x86_64 && !has_arm64;
    }

    false
}

fn scan_rosetta_apps() -> Vec<RosettaAppInfo> {
    use rayon::prelude::*;

    if std::env::consts::ARCH != "aarch64" {
        return Vec::new();
    }

    let apps_dir = Path::new("/Applications");
    let Ok(entries) = fs::read_dir(apps_dir) else {
        return Vec::new();
    };

    let app_paths: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().and_then(|e| e.to_str()) == Some("app"))
        .collect();

    let mut rosetta_apps: Vec<RosettaAppInfo> = app_paths
        .into_par_iter()
        .filter_map(|path| {
            let plist_path = path.join("Contents/Info.plist");
            let xml = read_plist_as_xml(&plist_path)?;
            let exec_name = extract_plist_string_from_xml(&xml, "CFBundleExecutable")?;
            let exec_path = path.join("Contents/MacOS").join(&exec_name);
            if !exec_path.exists() || !is_x86_64_only_macho(&exec_path) {
                return None;
            }

            let name = path
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or(exec_name);
            let size_bytes = get_path_size(&path);
            Some(RosettaAppInfo {
                name,
                path: path.to_string_lossy().to_string(),
                size_bytes,
                arch: "x86_64 (Rosetta 2)".to_string(),
            })
        })
        .collect();

    rosetta_apps.sort_by_key(|a| std::cmp::Reverse(a.size_bytes));
    rosetta_apps
}

pub fn run_bottleneck_audit() -> OptimizationReport {
    let (
        monitor,
        disks,
        tweaks,
        battery,
        power_assertions,
        rosetta_apps,
        startup_items,
        brew_services,
        extensions,
    ) = std::thread::scope(|s| {
        let t_monitor = s.spawn(get_system_monitor);
        let t_disks = s.spawn(get_disk_stats);
        let t_tweaks = s.spawn(|| get_lightweight_tweaks_state(None));
        let t_battery = s.spawn(read_battery_health);
        let t_power = s.spawn(read_power_assertions);
        let t_rosetta = s.spawn(scan_rosetta_apps);
        let t_startup = s.spawn(scan_startup_items);
        let t_services = s.spawn(scan_background_services);
        let t_ext = s.spawn(scan_background_extensions);

        (
            t_monitor.join().unwrap_or_else(|_| get_system_monitor()),
            t_disks.join().unwrap_or_default(),
            t_tweaks.join().unwrap_or_else(|_| get_lightweight_tweaks_state(None)),
            t_battery.join().ok().flatten(),
            t_power.join().unwrap_or_default(),
            t_rosetta.join().unwrap_or_default(),
            t_startup.join().unwrap_or_default(),
            t_services.join().unwrap_or_default(),
            t_ext.join().unwrap_or_default(),
        )
    });

    let mut issues: Vec<BottleneckIssue> = Vec::new();
    let mut score: i32 = 100;

    if let Some(primary) = disks.iter().find(|d| d.is_primary).or(disks.first()) {
        if primary.total_bytes > 0 {
            let used_pct = (primary.used_bytes as f64 / primary.total_bytes as f64) * 100.0;
            let free_gb = primary.available_bytes as f64 / 1_000_000_000.0;
            if used_pct >= 90.0 || free_gb < 20.0 {
                score -= 25;
                issues.push(BottleneckIssue {
                    id: "storage-critical".to_string(),
                    severity: "critical".to_string(),
                    category: "storage".to_string(),
                    title: format!("SSD Critically Full ({:.0}% used, {:.1} GB free)", used_pct, free_gb),
                    detail: "Low SSD headroom degrades APFS write speeds and throttles macOS virtual memory swap.".to_string(),
                    recommendation: "Free at least 25–40 GB using Dev Artifacts, Space Lens, or Smart Care.".to_string(),
                    action_type: Some("nav:developer-junk".to_string()),
                });
            } else if used_pct >= 82.0 {
                score -= 10;
                issues.push(BottleneckIssue {
                    id: "storage-warning".to_string(),
                    severity: "warning".to_string(),
                    category: "storage".to_string(),
                    title: format!("SSD Headroom Getting Tight ({:.0}% used)", used_pct),
                    detail: format!("Only {:.1} GB free on boot volume. Keeping >15–20% free preserves peak SSD performance.", free_gb),
                    recommendation: "Clean old caches or unused project build folders.".to_string(),
                    action_type: Some("nav:smart-scan".to_string()),
                });
            }
        }
    }

    let swap_mb = monitor.swap_used_bytes / (1024 * 1024);
    let total_ram_gb = monitor.memory.total_bytes as f64 / (1024.0 * 1024.0 * 1024.0);
    if swap_mb >= 1024 || monitor.memory.percentage_used >= 85.0 {
        score -= 15;
        issues.push(BottleneckIssue {
            id: "memory-swap-high".to_string(),
            severity: if swap_mb >= 2048 { "critical" } else { "warning" }.to_string(),
            category: "memory".to_string(),
            title: format!("Heavy Memory Pressure & Swap ({} MB swap)", swap_mb),
            detail: format!(
                "System has {:.0} GB RAM with {:.0}% active usage and {} MB written to SSD swap.",
                total_ram_gb, monitor.memory.percentage_used, swap_mb
            ),
            recommendation: "Close idle Electron/browser apps, stop background DB services, or purge inactive buffers.".to_string(),
            action_type: Some("action:purge-memory".to_string()),
        });
    }

    if let Some(heavy_daemon) = monitor.top_processes.iter().find(|p| {
        let lower = p.name.to_lowercase();
        (lower.contains("spotlight") || lower.contains("mds") || lower.contains("windowserver"))
            && p.cpu_usage >= 30.0
    }) {
        score -= 12;
        let is_spotlight = heavy_daemon.name.to_lowercase().contains("spotlight")
            || heavy_daemon.name.to_lowercase().contains("mds");
        issues.push(BottleneckIssue {
            id: format!("cpu-daemon-{}", heavy_daemon.name.to_lowercase()),
            severity: if heavy_daemon.cpu_usage >= 60.0 { "critical" } else { "warning" }.to_string(),
            category: "cpu".to_string(),
            title: format!("High CPU by {} ({:.1}%)", heavy_daemon.name, heavy_daemon.cpu_usage),
            detail: if is_spotlight {
                "Spotlight/Siri knowledge indexing is heavily taxing CPU cores.".to_string()
            } else {
                "WindowServer is working hard rendering blur/transparency effects.".to_string()
            },
            recommendation: if is_spotlight {
                "Disable unused Siri Suggestions & Apple Intelligence indexing in System Settings.".to_string()
            } else {
                "Enable Reduce Transparency & Reduce Motion in Lightweight Mode below.".to_string()
            },
            action_type: Some(if is_spotlight {
                "settings:siri".to_string()
            } else {
                "action:lightweight-mode".to_string()
            }),
        });
    } else if monitor.load_avg_1m > (monitor.cpu_cores as f64 * 0.75) {
        score -= 8;
        issues.push(BottleneckIssue {
            id: "cpu-load-high".to_string(),
            severity: "warning".to_string(),
            category: "cpu".to_string(),
            title: format!("Elevated CPU Load Average ({:.2})", monitor.load_avg_1m),
            detail: format!(
                "1-minute load average is {:.2} across {} cores.",
                monitor.load_avg_1m, monitor.cpu_cores
            ),
            recommendation: "Inspect the Heavy Consumers list to quit runaway background tasks.".to_string(),
            action_type: None,
        });
    }

    let tweak_enabled = |id: &str| {
        tweaks
            .items
            .iter()
            .find(|t| t.id == id)
            .map(|t| t.enabled)
            .unwrap_or(false)
    };

    if !tweak_enabled("reduce_transparency") || !tweak_enabled("reduce_motion") {
        let is_8gb = total_ram_gb <= 9.0;
        if is_8gb {
            score -= 6;
        }
        issues.push(BottleneckIssue {
            id: "visual-effects-default".to_string(),
            severity: if is_8gb { "warning" } else { "info" }.to_string(),
            category: "visual".to_string(),
            title: "macOS Blur & Window Animations Enabled".to_string(),
            detail: "Transparency blur and window animations increase WindowServer CPU & unified GPU memory load.".to_string(),
            recommendation: "Enable Lightweight Mode to cut compositor overhead and make UI transitions instant.".to_string(),
            action_type: Some("action:lightweight-mode".to_string()),
        });
    }

    let orphan_startup_count = startup_items.iter().filter(|i| i.is_orphan).count();
    let crash_loop_count = startup_items
        .iter()
        .filter(|i| matches!(i.last_exit_status, Some(code) if code != 0))
        .count();
    let orphan_ext_count = extensions.iter().filter(|e| e.is_orphan).count();

    if orphan_startup_count > 0 || crash_loop_count > 0 || orphan_ext_count > 0 {
        score -= ((orphan_startup_count + crash_loop_count + orphan_ext_count).min(5) * 3) as i32;
        issues.push(BottleneckIssue {
            id: "startup-ghosts".to_string(),
            severity: "warning".to_string(),
            category: "startup".to_string(),
            title: format!(
                "{} Orphan Daemon(s), {} Crash-Looping, {} Orphan Extension(s)",
                orphan_startup_count, crash_loop_count, orphan_ext_count
            ),
            detail: "Leftover background agents, drivers, or network extensions from uninstalled apps waste boot time and wake CPU.".to_string(),
            recommendation: "Open Startup Items to clean orphaned LaunchAgents, Audio HAL drivers, and extensions.".to_string(),
            action_type: Some("nav:startup-items".to_string()),
        });
    }

    let running_services_count = brew_services.iter().filter(|s| s.is_running).count();
    if running_services_count > 0 {
        score -= (running_services_count.min(3) * 2) as i32;
        let names: Vec<String> = brew_services
            .iter()
            .filter(|s| s.is_running)
            .map(|s| s.name.clone())
            .collect();
        issues.push(BottleneckIssue {
            id: "brew-services-running".to_string(),
            severity: "info".to_string(),
            category: "startup".to_string(),
            title: format!("{} Homebrew Service(s) Running at Boot", running_services_count),
            detail: format!("Active services: {}. Running databases continuously consumes RAM even when idle.", names.join(", ")),
            recommendation: "Stop idle services in Startup Items → Brew Services and start them on demand.".to_string(),
            action_type: Some("nav:startup-items".to_string()),
        });
    }

    if !rosetta_apps.is_empty() {
        score -= 4;
        let app_names: Vec<String> = rosetta_apps.iter().take(4).map(|a| a.name.clone()).collect();
        issues.push(BottleneckIssue {
            id: "rosetta-apps".to_string(),
            severity: "info".to_string(),
            category: "rosetta".to_string(),
            title: format!("{} Intel (Rosetta 2) App(s) Installed", rosetta_apps.len()),
            detail: format!("Detected x86_64-only apps: {}. Emulated apps use extra RAM and CPU on Apple Silicon.", app_names.join(", ")),
            recommendation: "Replace with Apple Silicon native builds when available.".to_string(),
            action_type: None,
        });
    }

    if !tweak_enabled("power_nap_off") {
        score -= 4;
        issues.push(BottleneckIssue {
            id: "powernap-enabled".to_string(),
            severity: "info".to_string(),
            category: "power".to_string(),
            title: "Power Nap Is Enabled".to_string(),
            detail: "Power Nap periodically wakes your Mac during sleep for background sync, increasing battery wear.".to_string(),
            recommendation: "Turn off Power Nap in Lightweight Mode below to save battery cycles.".to_string(),
            action_type: None,
        });
    }

    if let Some(ref b) = battery {
        if let Some(cap) = b.max_capacity_pct {
            if cap <= 80 {
                issues.push(BottleneckIssue {
                    id: "battery-wear".to_string(),
                    severity: "warning".to_string(),
                    category: "power".to_string(),
                    title: format!("Battery Capacity at {}% ({} Cycles)", cap, b.cycle_count.unwrap_or(0)),
                    detail: "Battery health is near or at Apple's 80% service threshold. Heavy background CPU worsens thermal throttling.".to_string(),
                    recommendation: "Keep background services minimal and Power Nap disabled.".to_string(),
                    action_type: Some("settings:battery".to_string()),
                });
            }
        }
    }

    OptimizationReport {
        health_score: score.clamp(15, 100) as u8,
        issues,
        battery,
        power_assertions,
        rosetta_apps,
        tweaks,
        orphan_startup_count,
        crash_loop_count,
        running_services_count,
    }
}

// ---------------------------------------------------------------------------
// Shell Startup Profiler & Optimizer (~/.zshrc)
// ---------------------------------------------------------------------------

fn zshrc_paths() -> Option<(PathBuf, PathBuf)> {
    let home = dirs::home_dir()?;
    Some((home.join(".zshrc"), home.join(".zshrc.sikat-backup")))
}

fn measure_zsh_startup_ms() -> u64 {
    let start = Instant::now();
    let _ = silent_command("/bin/zsh")
        .args(["-i", "-c", "exit"])
        .output();
    start.elapsed().as_millis() as u64
}

pub fn inspect_zshrc_content(content: &str) -> (Vec<ShellBottleneck>, usize, bool) {
    let mut bottlenecks = Vec::new();
    let mut seen_path_exports: HashSet<String> = HashSet::new();
    let mut duplicate_path_count: usize = 0;

    let mut has_eager_nvm = false;
    let mut has_eager_sdkman = false;
    let mut has_omz_auto = false;
    let already_lazy_nvm = content.contains("# sikat-lazy-nvm");
    let already_lazy_sdkman = content.contains("# sikat-lazy-sdkman");

    for (idx, raw_line) in content.lines().enumerate() {
        let line_no = idx + 1;
        let trimmed = raw_line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }

        if !already_lazy_nvm
            && !has_eager_nvm
            && trimmed.contains("nvm.sh")
            && (trimmed.contains("source ") || trimmed.contains("\\. ") || trimmed.contains(". "))
        {
            has_eager_nvm = true;
            bottlenecks.push(ShellBottleneck {
                id: "eager-nvm".to_string(),
                line_number: Some(line_no),
                severity: "high".to_string(),
                title: "Eager NVM Initialization (+350–600ms)".to_string(),
                detail: "Sourcing nvm.sh on every shell launch runs heavy Node version checks. Lazy-loading nvm speeds up every new terminal tab.".to_string(),
            });
        }

        if !already_lazy_sdkman
            && !has_eager_sdkman
            && trimmed.contains("sdkman-init.sh")
            && (trimmed.contains("source ") || trimmed.contains(". "))
        {
            has_eager_sdkman = true;
            bottlenecks.push(ShellBottleneck {
                id: "eager-sdkman".to_string(),
                line_number: Some(line_no),
                severity: "high".to_string(),
                title: "Eager SDKMAN Initialization (+200–400ms)".to_string(),
                detail: "Sourcing sdkman-init.sh scans candidate directories on every shell launch. Lazy-loading sdk defers this until you run `sdk`.".to_string(),
            });
        }

        if !has_omz_auto && trimmed.contains("zstyle ':omz:update' mode auto") {
            has_omz_auto = true;
            bottlenecks.push(ShellBottleneck {
                id: "omz-auto-update".to_string(),
                line_number: Some(line_no),
                severity: "medium".to_string(),
                title: "Oh-My-Zsh Auto-Update Enabled".to_string(),
                detail: "Automatic update checks can stall shell initialization. Switching to 'reminder' mode avoids unexpected pauses.".to_string(),
            });
        }

        if trimmed.contains("conda.sh") || trimmed.contains("conda shell.zsh hook") {
            bottlenecks.push(ShellBottleneck {
                id: format!("eager-conda-{}", line_no),
                line_number: Some(line_no),
                severity: "medium".to_string(),
                title: "Eager Conda Hook Detected".to_string(),
                detail: "Conda shell initialization adds ~200–500ms to startup. Consider running `conda config --set auto_activate_base false`.".to_string(),
            });
        }

        if trimmed.starts_with("export PATH=") && !seen_path_exports.insert(trimmed.to_string()) {
            duplicate_path_count += 1;
        }
    }

    if duplicate_path_count > 0 {
        bottlenecks.push(ShellBottleneck {
            id: "duplicate-path".to_string(),
            line_number: None,
            severity: "low".to_string(),
            title: format!("{} Duplicate `export PATH` Line(s)", duplicate_path_count),
            detail: "Redundant PATH exports lengthen PATH lookups and clutter ~/.zshrc.".to_string(),
        });
    }

    let can_auto_optimize =
        has_eager_nvm || has_eager_sdkman || has_omz_auto || duplicate_path_count > 0;

    (bottlenecks, duplicate_path_count, can_auto_optimize)
}

pub fn rewrite_zshrc_optimized(content: &str) -> String {
    let mut output_lines: Vec<String> = Vec::new();
    let mut seen_path_exports: HashSet<String> = HashSet::new();
    let already_lazy_nvm = content.contains("# sikat-lazy-nvm");
    let already_lazy_sdkman = content.contains("# sikat-lazy-sdkman");
    let mut inserted_lazy_nvm = already_lazy_nvm;
    let mut inserted_lazy_sdkman = already_lazy_sdkman;

    for raw_line in content.lines() {
        let trimmed = raw_line.trim();

        if trimmed.starts_with("export PATH=") && !seen_path_exports.insert(trimmed.to_string()) {
            continue;
        }

        if trimmed.starts_with("zstyle ':omz:update' mode auto") {
            output_lines.push(
                "zstyle ':omz:update' mode reminder  # Optimized by Sikat Cleaner".to_string(),
            );
            continue;
        }

        if !already_lazy_nvm
            && !trimmed.starts_with('#')
            && (trimmed.contains("nvm.sh") || trimmed.contains("NVM_DIR/bash_completion"))
            && (trimmed.contains("source ") || trimmed.contains("\\. ") || trimmed.contains(". "))
        {
            if !inserted_lazy_nvm {
                inserted_lazy_nvm = true;
                output_lines.push("# sikat-lazy-nvm (Lazy-loaded by Sikat Cleaner for fast shell startup)".to_string());
                output_lines.push("if [ -d \"$NVM_DIR/versions/node\" ]; then".to_string());
                output_lines.push("  _sikat_nvm_default=$(cat \"$NVM_DIR/alias/default\" 2>/dev/null)".to_string());
                output_lines.push("  _sikat_nvm_bin=$(/usr/bin/find \"$NVM_DIR/versions/node\" -mindepth 1 -maxdepth 1 -type d -name 'v*' 2>/dev/null | /usr/bin/sort -V | /usr/bin/tail -n 1)".to_string());
                output_lines.push("  if [ -n \"$_sikat_nvm_default\" ] && [ -d \"$NVM_DIR/versions/node/$_sikat_nvm_default/bin\" ]; then".to_string());
                output_lines.push("    export PATH=\"$NVM_DIR/versions/node/$_sikat_nvm_default/bin:$PATH\"".to_string());
                output_lines.push("  elif [ -n \"$_sikat_nvm_bin\" ] && [ -d \"$_sikat_nvm_bin/bin\" ]; then".to_string());
                output_lines.push("    export PATH=\"$_sikat_nvm_bin/bin:$PATH\"".to_string());
                output_lines.push("  fi".to_string());
                output_lines.push("fi".to_string());
                output_lines.push("nvm() {".to_string());
                output_lines.push("  unset -f nvm".to_string());
                output_lines.push("  [ -s \"$NVM_DIR/nvm.sh\" ] && \\. \"$NVM_DIR/nvm.sh\"".to_string());
                output_lines.push("  [ -s \"$NVM_DIR/bash_completion\" ] && \\. \"$NVM_DIR/bash_completion\"".to_string());
                output_lines.push("  nvm \"$@\"".to_string());
                output_lines.push("}".to_string());
            }
            continue;
        }

        if !already_lazy_sdkman
            && !trimmed.starts_with('#')
            && trimmed.contains("sdkman-init.sh")
            && (trimmed.contains("source ") || trimmed.contains(". "))
        {
            if !inserted_lazy_sdkman {
                inserted_lazy_sdkman = true;
                output_lines.push("# sikat-lazy-sdkman (Lazy-loaded by Sikat Cleaner for fast shell startup)".to_string());
                output_lines.push("sdk() {".to_string());
                output_lines.push("  unset -f sdk".to_string());
                output_lines.push("  [[ -s \"$HOME/.sdkman/bin/sdkman-init.sh\" ]] && source \"$HOME/.sdkman/bin/sdkman-init.sh\"".to_string());
                output_lines.push("  sdk \"$@\"".to_string());
                output_lines.push("}".to_string());
            }
            continue;
        }

        output_lines.push(raw_line.to_string());
    }

    let mut result = output_lines.join("\n");
    if content.ends_with('\n') && !result.ends_with('\n') {
        result.push('\n');
    }
    result
}

pub fn analyze_shell_profile() -> ShellProfileReport {
    let Some((zshrc_path, backup_path)) = zshrc_paths() else {
        return ShellProfileReport {
            shell_name: "Zsh".to_string(),
            profile_path: "~/.zshrc".to_string(),
            exists: false,
            startup_ms: 0,
            bottlenecks: Vec::new(),
            duplicate_path_count: 0,
            can_auto_optimize: false,
            has_backup: false,
        };
    };

    let exists = zshrc_path.exists();
    let has_backup = backup_path.exists();
    let startup_ms = measure_zsh_startup_ms();

    let (bottlenecks, duplicate_path_count, can_auto_optimize) = if exists {
        match fs::read_to_string(&zshrc_path) {
            Ok(content) => inspect_zshrc_content(&content),
            Err(_) => (Vec::new(), 0, false),
        }
    } else {
        (Vec::new(), 0, false)
    };

    ShellProfileReport {
        shell_name: "Zsh".to_string(),
        profile_path: zshrc_path.to_string_lossy().to_string(),
        exists,
        startup_ms,
        bottlenecks,
        duplicate_path_count,
        can_auto_optimize,
        has_backup,
    }
}

pub fn optimize_shell_profile() -> Result<ShellProfileReport, String> {
    let (zshrc_path, backup_path) =
        zshrc_paths().ok_or_else(|| "Could not determine home directory".to_string())?;
    if !zshrc_path.exists() {
        return Err("~/.zshrc does not exist.".to_string());
    }

    let original = fs::read_to_string(&zshrc_path)
        .map_err(|e| format!("Failed to read ~/.zshrc: {}", e))?;

    if !backup_path.exists() {
        fs::write(&backup_path, &original)
            .map_err(|e| format!("Failed to write backup ~/.zshrc.sikat-backup: {}", e))?;
    }

    let optimized = rewrite_zshrc_optimized(&original);
    fs::write(&zshrc_path, optimized)
        .map_err(|e| format!("Failed to write optimized ~/.zshrc: {}", e))?;

    Ok(analyze_shell_profile())
}

pub fn restore_shell_profile() -> Result<ShellProfileReport, String> {
    let (zshrc_path, backup_path) =
        zshrc_paths().ok_or_else(|| "Could not determine home directory".to_string())?;
    if !backup_path.exists() {
        return Err("No backup file found at ~/.zshrc.sikat-backup".to_string());
    }

    let backup_content = fs::read_to_string(&backup_path)
        .map_err(|e| format!("Failed to read backup: {}", e))?;
    fs::write(&zshrc_path, backup_content)
        .map_err(|e| format!("Failed to restore ~/.zshrc: {}", e))?;
    let _ = fs::remove_file(&backup_path);

    Ok(analyze_shell_profile())
}
