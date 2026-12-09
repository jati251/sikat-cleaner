use crate::core::process::{ps_quote, silent_command};
use crate::core::system_monitor::{get_disk_stats, get_system_monitor};
use crate::models::{
    BatteryHealth, BottleneckIssue, LightweightTweaksState, OptimizationReport, PowerAssertionInfo,
    ShellBottleneck, ShellProfileReport, TweakItem,
};
use crate::platform::windows::startup::{
    scan_background_extensions, scan_background_services, scan_startup_items,
};
use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;
use std::time::Instant;

fn run_ps_script(script: &str) -> Result<String, String> {
    let out = silent_command("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .output()
        .map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

fn ps_set_hkcu_dword(subkey: &str, name: &str, val: u32) -> String {
    format!(
        "if (-not (Test-Path {k})) {{ New-Item -Path {k} -Force | Out-Null }}; Set-ItemProperty -Path {k} -Name {n} -Value {v} -Type DWord;",
        k = ps_quote(subkey),
        n = ps_quote(name),
        v = val
    )
}

fn ps_set_hkcu_string(subkey: &str, name: &str, val: &str) -> String {
    format!(
        "if (-not (Test-Path {k})) {{ New-Item -Path {k} -Force | Out-Null }}; Set-ItemProperty -Path {k} -Name {n} -Value {v} -Type String;",
        k = ps_quote(subkey),
        n = ps_quote(name),
        v = ps_quote(val)
    )
}

pub fn get_lightweight_tweaks_state(partial_notice: Option<String>) -> LightweightTweaksState {
    // Batch all 5 HKCU reads into a single PowerShell invocation (instead of 5 separate cold starts).
    let read_script = r#"
function Get-RegVal($p, $n) {
  try { $v = (Get-ItemProperty -Path $p -Name $n -ErrorAction Stop).$n; if ($null -ne $v) { return [string]$v } } catch {}
  return ''
}
[PSCustomObject]@{
  EnableTransparency = Get-RegVal 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' 'EnableTransparency'
  MinAnimate         = Get-RegVal 'HKCU:\Control Panel\Desktop\WindowMetrics' 'MinAnimate'
  TaskbarAnimations  = Get-RegVal 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced' 'TaskbarAnimations'
  GlobalUserDisabled = Get-RegVal 'HKCU:\Software\Microsoft\Windows\CurrentVersion\BackgroundAccessApplications' 'GlobalUserDisabled'
  SoftLandingEnabled = Get-RegVal 'HKCU:\Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager' 'SoftLandingEnabled'
} | ConvertTo-Json -Compress
"#;

    let parsed: Option<serde_json::Value> = run_ps_script(read_script)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok());

    let reg_str = |key: &str| -> Option<&str> {
        parsed
            .as_ref()
            .and_then(|v| v.get(key))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
    };

    let reduce_transparency = reg_str("EnableTransparency")
        .map(|v| v == "0")
        .unwrap_or(false);
    let disable_window_animations = reg_str("MinAnimate").map(|v| v == "0").unwrap_or(false);
    let reduce_motion = reg_str("TaskbarAnimations")
        .map(|v| v == "0")
        .unwrap_or(false);
    let bg_apps_disabled = reg_str("GlobalUserDisabled")
        .map(|v| v == "1")
        .unwrap_or(false);
    let tips_disabled = reg_str("SoftLandingEnabled")
        .map(|v| v == "0")
        .unwrap_or(false);

    let items = vec![
        TweakItem {
            id: "reduce_transparency".to_string(),
            label: "Disable Transparency Effects (Mica / Acrylic)".to_string(),
            description: "Turns off DWM blur & translucency to cut GPU & desktop compositor RAM usage.".to_string(),
            enabled: reduce_transparency,
            requires_admin: false,
            included_in_preset: true,
        },
        TweakItem {
            id: "disable_window_animations".to_string(),
            label: "Disable Window Minimize/Maximize Animations".to_string(),
            description: "Makes Windows apps open, minimize, and maximize instantaneously.".to_string(),
            enabled: disable_window_animations,
            requires_admin: false,
            included_in_preset: true,
        },
        TweakItem {
            id: "reduce_motion".to_string(),
            label: "Disable Taskbar Animations".to_string(),
            description: "Removes taskbar hover & transition animations for snappier responsiveness.".to_string(),
            enabled: reduce_motion,
            requires_admin: false,
            included_in_preset: true,
        },
        TweakItem {
            id: "disable_background_apps".to_string(),
            label: "Restrict Background Store Apps".to_string(),
            description: "Stops idle Microsoft Store UWP apps from waking up and draining RAM/battery.".to_string(),
            enabled: bg_apps_disabled,
            requires_admin: false,
            included_in_preset: true,
        },
        TweakItem {
            id: "disable_tips_suggestions".to_string(),
            label: "Disable Windows Tips & Start Suggestions".to_string(),
            description: "Stops background ContentDeliveryManager suggestion fetches and Start tips.".to_string(),
            enabled: tips_disabled,
            requires_admin: false,
            included_in_preset: false,
        },
    ];

    let preset_active =
        reduce_transparency && disable_window_animations && reduce_motion && bg_apps_disabled;

    LightweightTweaksState {
        items,
        preset_active,
        partial_notice,
    }
}

fn tweak_ps_snippet(tweak_id: &str, enable: bool) -> Result<String, String> {
    match tweak_id {
        "reduce_transparency" => Ok(ps_set_hkcu_dword(
            "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
            "EnableTransparency",
            if enable { 0 } else { 1 },
        )),
        "disable_window_animations" => Ok(ps_set_hkcu_string(
            "HKCU:\\Control Panel\\Desktop\\WindowMetrics",
            "MinAnimate",
            if enable { "0" } else { "1" },
        )),
        "reduce_motion" => Ok(ps_set_hkcu_dword(
            "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced",
            "TaskbarAnimations",
            if enable { 0 } else { 1 },
        )),
        "disable_background_apps" => Ok(ps_set_hkcu_dword(
            "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\BackgroundAccessApplications",
            "GlobalUserDisabled",
            if enable { 1 } else { 0 },
        )),
        "disable_tips_suggestions" => {
            let val = if enable { 0 } else { 1 };
            let key = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager";
            Ok(format!(
                "{}\n{}\n{}",
                ps_set_hkcu_dword(key, "SoftLandingEnabled", val),
                ps_set_hkcu_dword(key, "SystemPaneSuggestionsEnabled", val),
                ps_set_hkcu_dword(key, "SubscribedContent-338389Enabled", val),
            ))
        }
        _ => Err(format!("Unknown Windows tweak identifier: {}", tweak_id)),
    }
}

pub fn apply_lightweight_tweak(
    tweak_id: &str,
    enable: bool,
) -> Result<LightweightTweaksState, String> {
    let snippet = tweak_ps_snippet(tweak_id, enable)?;
    run_ps_script(&snippet)?;
    Ok(get_lightweight_tweaks_state(None))
}

pub fn apply_lightweight_preset(enable_all: bool) -> Result<LightweightTweaksState, String> {
    // Batch all 4 preset writes into a single PowerShell invocation and read state once at the end.
    let combined = [
        tweak_ps_snippet("reduce_transparency", enable_all)?,
        tweak_ps_snippet("disable_window_animations", enable_all)?,
        tweak_ps_snippet("reduce_motion", enable_all)?,
        tweak_ps_snippet("disable_background_apps", enable_all)?,
    ]
    .join("\n");
    run_ps_script(&combined)?;
    Ok(get_lightweight_tweaks_state(None))
}

fn read_battery_health() -> Option<BatteryHealth> {
    let script = r#"
$b = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $b) { exit 0 }
$src = if ($b.BatteryStatus -in @(2,6,7,8,9)) { 'AC Power' } else { 'Battery' }
$full = $null; $design = $null; $cycles = $null
try {
  $static = Get-CimInstance -Namespace root\wmi -ClassName BatteryStaticData -ErrorAction SilentlyContinue | Select-Object -First 1
  $fullObj = Get-CimInstance -Namespace root\wmi -ClassName BatteryFullChargedCapacity -ErrorAction SilentlyContinue | Select-Object -First 1
  $cycObj = Get-CimInstance -Namespace root\wmi -ClassName BatteryCycleCount -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($static -and $static.DesignedCapacity -gt 0 -and $fullObj -and $fullObj.FullChargedCapacity -gt 0) {
    $full = [math]::Min(100, [math]::Round(($fullObj.FullChargedCapacity / $static.DesignedCapacity) * 100))
  }
  if ($cycObj -and $cycObj.CycleCount -gt 0) { $cycles = [int]$cycObj.CycleCount }
} catch {}
[PSCustomObject]@{
  ChargePct = [int]$b.EstimatedChargeRemaining
  PowerSource = $src
  MaxCapacityPct = $full
  CycleCount = $cycles
  Condition = if ($b.Status) { [string]$b.Status } else { 'Normal' }
} | ConvertTo-Json -Compress
"#;

    let out = silent_command("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if text.is_empty() {
        return None;
    }
    let val: serde_json::Value = serde_json::from_str(&text).ok()?;
    Some(BatteryHealth {
        cycle_count: val.get("CycleCount").and_then(|v| v.as_u64()).map(|n| n as u32),
        max_capacity_pct: val
            .get("MaxCapacityPct")
            .and_then(|v| v.as_u64())
            .map(|n| n as u32),
        condition: val
            .get("Condition")
            .and_then(|v| v.as_str())
            .unwrap_or("Normal")
            .to_string(),
        charge_pct: val.get("ChargePct").and_then(|v| v.as_u64()).map(|n| n as u32),
        power_source: val
            .get("PowerSource")
            .and_then(|v| v.as_str())
            .unwrap_or("AC Power")
            .to_string(),
    })
}

fn read_power_assertions() -> Vec<PowerAssertionInfo> {
    let out = match silent_command("powercfg").arg("/requests").output() {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).to_string(),
        _ => return Vec::new(),
    };

    let mut results = Vec::new();
    let mut current_section = "";
    for raw_line in out.lines() {
        let line = raw_line.trim();
        if line.starts_with("DISPLAY:") {
            current_section = "PreventDisplaySleep";
            continue;
        } else if line.starts_with("SYSTEM:") {
            current_section = "PreventSystemSleep";
            continue;
        } else if line.ends_with(':') {
            current_section = "";
            continue;
        }

        if !current_section.is_empty() && line.starts_with("[PROCESS]") {
            let proc_raw = line.trim_start_matches("[PROCESS]").trim();
            let proc_name = proc_raw
                .rsplit('\\')
                .next()
                .unwrap_or(proc_raw)
                .to_string();
            results.push(PowerAssertionInfo {
                pid: 0,
                process_name: proc_name,
                assertion_type: current_section.to_string(),
                reason: "Active Windows power request".to_string(),
            });
        }
    }
    results
}

pub fn run_bottleneck_audit() -> OptimizationReport {
    let (monitor, disks, tweaks, battery, power_assertions, startup_items, services, extensions) =
        std::thread::scope(|s| {
            let t_monitor = s.spawn(get_system_monitor);
            let t_disks = s.spawn(get_disk_stats);
            let t_tweaks = s.spawn(|| get_lightweight_tweaks_state(None));
            let t_battery = s.spawn(read_battery_health);
            let t_power = s.spawn(read_power_assertions);
            let t_startup = s.spawn(scan_startup_items);
            let t_services = s.spawn(scan_background_services);
            let t_ext = s.spawn(scan_background_extensions);

            (
                t_monitor.join().unwrap_or_else(|_| get_system_monitor()),
                t_disks.join().unwrap_or_default(),
                t_tweaks
                    .join()
                    .unwrap_or_else(|_| get_lightweight_tweaks_state(None)),
                t_battery.join().ok().flatten(),
                t_power.join().unwrap_or_default(),
                t_startup.join().unwrap_or_default(),
                t_services.join().unwrap_or_default(),
                t_ext.join().unwrap_or_default(),
            )
        });

    let mut issues: Vec<BottleneckIssue> = Vec::new();
    let mut score: i32 = 100;

    // 1. Primary Drive Headroom
    if let Some(primary) = disks.iter().find(|d| d.is_primary).or(disks.first()) {
        if primary.total_bytes > 0 {
            let used_pct = (primary.used_bytes as f64 / primary.total_bytes as f64) * 100.0;
            let free_gb = primary.available_bytes as f64 / (1024.0 * 1024.0 * 1024.0);
            if used_pct >= 90.0 || free_gb < 20.0 {
                score -= 25;
                issues.push(BottleneckIssue {
                    id: "storage-critical".to_string(),
                    severity: "critical".to_string(),
                    category: "storage".to_string(),
                    title: format!("System Drive Critically Full ({:.0}% used, {:.1} GB free)", used_pct, free_gb),
                    detail: "Low SSD headroom slows NTFS write caching, Windows Update staging, and pagefile paging.".to_string(),
                    recommendation: "Reclaim space using Smart Care, Dev Artifacts, or Space Lens.".to_string(),
                    action_type: Some("nav:developer-junk".to_string()),
                });
            } else if used_pct >= 82.0 {
                score -= 10;
                issues.push(BottleneckIssue {
                    id: "storage-warning".to_string(),
                    severity: "warning".to_string(),
                    category: "storage".to_string(),
                    title: format!("System Drive Getting Tight ({:.0}% used)", used_pct),
                    detail: format!("Only {:.1} GB free on {}. Keeping >15% free preserves peak SSD performance.", free_gb, primary.mount_point),
                    recommendation: "Clean temp caches, shader caches, or old build artifacts.".to_string(),
                    action_type: Some("nav:smart-scan".to_string()),
                });
            }
        }
    }

    // 2. RAM & Pagefile Pressure
    let swap_mb = monitor.swap_used_bytes / (1024 * 1024);
    let total_ram_gb = monitor.memory.total_bytes as f64 / (1024.0 * 1024.0 * 1024.0);
    if monitor.memory.percentage_used >= 85.0 || swap_mb >= 4096 {
        score -= 15;
        issues.push(BottleneckIssue {
            id: "memory-pressure".to_string(),
            severity: if monitor.memory.percentage_used >= 92.0 { "critical" } else { "warning" }.to_string(),
            category: "memory".to_string(),
            title: format!("High Memory Usage ({:.0}% RAM, {} MB Commit/Page)", monitor.memory.percentage_used, swap_mb),
            detail: format!("System has {:.0} GB physical RAM with high active working-set pressure.", total_ram_gb),
            recommendation: "Close heavy browsers/Electron apps, stop idle dev services, or trim working sets.".to_string(),
            action_type: Some("action:purge-memory".to_string()),
        });
    }

    // 3. Heavy Windows Background Processes
    if let Some(heavy) = monitor.top_processes.iter().find(|p| {
        let lower = p.name.to_lowercase();
        (lower.contains("searchindexer") || lower.contains("dwm") || lower.contains("msmpeng"))
            && p.cpu_usage >= 30.0
    }) {
        score -= 12;
        let is_search = heavy.name.to_lowercase().contains("searchindexer");
        issues.push(BottleneckIssue {
            id: format!("cpu-heavy-{}", heavy.name.to_lowercase()),
            severity: if heavy.cpu_usage >= 60.0 { "critical" } else { "warning" }.to_string(),
            category: "cpu".to_string(),
            title: format!("High CPU by {} ({:.1}%)", heavy.name, heavy.cpu_usage),
            detail: if is_search {
                "Windows Search Indexer is actively scanning files and consuming CPU.".to_string()
            } else {
                "Desktop Window Manager / background Defender scan is spiking CPU.".to_string()
            },
            recommendation: if is_search {
                "Adjust indexed folders in Windows Settings or restart WSearch in Repair Center.".to_string()
            } else {
                "Enable Lightweight Mode below to cut DWM blur & animation overhead.".to_string()
            },
            action_type: Some(if is_search {
                "settings:siri".to_string()
            } else {
                "action:lightweight-mode".to_string()
            }),
        });
    }

    // 4. Visual Effects Check
    if !tweaks.preset_active {
        let is_8gb = total_ram_gb <= 9.0;
        if is_8gb {
            score -= 6;
        }
        issues.push(BottleneckIssue {
            id: "visual-effects-default".to_string(),
            severity: if is_8gb { "warning" } else { "info" }.to_string(),
            category: "visual".to_string(),
            title: "Windows Transparency & Window Animations Enabled".to_string(),
            detail: "Acrylic/Mica transparency, animations, and background Store apps add DWM GPU and RAM overhead.".to_string(),
            recommendation: "Enable Lightweight Mode below for faster transitions and lower idle memory.".to_string(),
            action_type: Some("action:lightweight-mode".to_string()),
        });
    }

    // 5. Orphan Startup Entries & Scheduled Tasks
    let orphan_startup_count = startup_items.iter().filter(|i| i.is_orphan).count();
    let orphan_task_count = extensions.iter().filter(|e| e.is_orphan).count();
    if orphan_startup_count > 0 || orphan_task_count > 0 {
        score -= ((orphan_startup_count + orphan_task_count).min(5) * 3) as i32;
        issues.push(BottleneckIssue {
            id: "startup-ghosts".to_string(),
            severity: "warning".to_string(),
            category: "startup".to_string(),
            title: format!(
                "{} Orphan Startup Entry(s), {} Orphan Scheduled Task(s)",
                orphan_startup_count, orphan_task_count
            ),
            detail: "Registry Run keys or Scheduled Tasks pointing to missing executables slow down Windows login.".to_string(),
            recommendation: "Open Startup Items to disable or remove broken entries cleanly.".to_string(),
            action_type: Some("nav:startup-items".to_string()),
        });
    }

    // 6. Running Developer Windows Services
    let running_services_count = services.iter().filter(|s| s.is_running).count();
    if running_services_count > 0 {
        score -= (running_services_count.min(3) * 2) as i32;
        let names: Vec<String> = services
            .iter()
            .filter(|s| s.is_running)
            .take(5)
            .map(|s| s.name.clone())
            .collect();
        issues.push(BottleneckIssue {
            id: "win-services-running".to_string(),
            severity: "info".to_string(),
            category: "startup".to_string(),
            title: format!("{} Dev Background Service(s) Running", running_services_count),
            detail: format!("Active services: {}. Databases and containers consume RAM continuously when idle.", names.join(", ")),
            recommendation: "Stop idle services in Startup Items → Background Services when not needed.".to_string(),
            action_type: Some("nav:startup-items".to_string()),
        });
    }

    if let Some(ref b) = battery {
        if let Some(cap) = b.max_capacity_pct {
            if cap <= 80 {
                issues.push(BottleneckIssue {
                    id: "battery-wear".to_string(),
                    severity: "warning".to_string(),
                    category: "power".to_string(),
                    title: format!("Battery Wear at {}% Full Charge Capacity", cap),
                    detail: "Battery capacity has degraded below 80% of designed capacity.".to_string(),
                    recommendation: "Restrict background apps in Lightweight Mode and review Power & Battery settings.".to_string(),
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
        rosetta_apps: Vec::new(),
        tweaks,
        orphan_startup_count,
        crash_loop_count: 0,
        running_services_count,
    }
}

// ---------------------------------------------------------------------------
// PowerShell Startup Profiler & Optimizer ($PROFILE)
// ---------------------------------------------------------------------------

fn detect_powershell_profile() -> (String, Option<(PathBuf, PathBuf)>) {
    // Prefer PowerShell 7 (pwsh) if installed and profile exists, else Windows PowerShell 5.1
    let probe_shells = [("pwsh.exe", "PowerShell 7"), ("powershell.exe", "Windows PowerShell")];

    for (bin, label) in probe_shells {
        if let Ok(o) = silent_command(bin)
            .args(["-NoProfile", "-NonInteractive", "-Command", "$PROFILE"])
            .output()
        {
            if o.status.success() {
                let path_str = String::from_utf8_lossy(&o.stdout).trim().to_string();
                if !path_str.is_empty() {
                    let p = PathBuf::from(&path_str);
                    if p.exists() || bin == "powershell.exe" {
                        let backup = PathBuf::from(format!("{}.sikat-backup", path_str));
                        return (label.to_string(), Some((p, backup)));
                    }
                }
            }
        }
    }

    if let Some(docs) = dirs::document_dir() {
        let p = docs.join("WindowsPowerShell\\Microsoft.PowerShell_profile.ps1");
        let backup = PathBuf::from(format!("{}.sikat-backup", p.to_string_lossy()));
        return ("Windows PowerShell".to_string(), Some((p, backup)));
    }

    ("PowerShell".to_string(), None)
}

fn measure_powershell_startup_ms(shell_name: &str) -> u64 {
    let bin = if shell_name.contains('7') {
        "pwsh.exe"
    } else {
        "powershell.exe"
    };
    let start = Instant::now();
    let _ = silent_command(bin).args(["-NoLogo", "-Command", "exit"]).output();
    start.elapsed().as_millis() as u64
}

pub fn inspect_ps_profile(content: &str) -> (Vec<ShellBottleneck>, usize, bool) {
    let mut bottlenecks = Vec::new();
    let mut seen_path_lines: HashSet<String> = HashSet::new();
    let mut duplicate_path_count: usize = 0;
    let mut has_blocking_update = false;
    let mut has_eager_conda = false;

    for (idx, raw_line) in content.lines().enumerate() {
        let line_no = idx + 1;
        let trimmed = raw_line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let lower = trimmed.to_lowercase();

        if !has_eager_conda && lower.contains("conda") && lower.contains("shell.powershell") {
            has_eager_conda = true;
            bottlenecks.push(ShellBottleneck {
                id: "eager-conda".to_string(),
                line_number: Some(line_no),
                severity: "high".to_string(),
                title: "Eager Conda PowerShell Hook (+400–900ms)".to_string(),
                detail: "Initializing Conda on every PowerShell launch significantly delays prompt readiness. Run `conda config --set auto_activate_base false` or invoke conda lazily.".to_string(),
            });
        }

        if lower.contains("import-module")
            && (lower.contains("az")
                || lower.contains("aws")
                || lower.contains("posh-git")
                || lower.contains("terminal-icons"))
        {
            bottlenecks.push(ShellBottleneck {
                id: format!("heavy-module-{}", line_no),
                line_number: Some(line_no),
                severity: "medium".to_string(),
                title: "Heavy Eager Module Import".to_string(),
                detail: format!(
                    "Line {} eagerly imports a heavy module on every shell start (`{}`).",
                    line_no, trimmed
                ),
            });
        }

        if lower.contains("update-module") || lower.contains("winget upgrade") {
            has_blocking_update = true;
            bottlenecks.push(ShellBottleneck {
                id: format!("blocking-update-{}", line_no),
                line_number: Some(line_no),
                severity: "high".to_string(),
                title: "Network Update Check in Profile".to_string(),
                detail: "Running update checks inside $PROFILE blocks terminal startup waiting for network I/O.".to_string(),
            });
        }

        if lower.contains("$env:path") && !seen_path_lines.insert(lower) {
            duplicate_path_count += 1;
        }
    }

    if duplicate_path_count > 0 {
        bottlenecks.push(ShellBottleneck {
            id: "duplicate-path".to_string(),
            line_number: None,
            severity: "low".to_string(),
            title: format!("{} Duplicate `$env:PATH` Line(s)", duplicate_path_count),
            detail: "Redundant $env:PATH updates lengthen lookups and clutter $PROFILE.".to_string(),
        });
    }

    let can_auto_optimize = duplicate_path_count > 0 || has_blocking_update;
    (bottlenecks, duplicate_path_count, can_auto_optimize)
}

fn rewrite_ps_profile_optimized(content: &str) -> String {
    let mut output_lines = Vec::new();
    let mut seen_path_lines: HashSet<String> = HashSet::new();

    for raw_line in content.lines() {
        let trimmed = raw_line.trim();
        let lower = trimmed.to_lowercase();

        if !trimmed.starts_with('#')
            && lower.contains("$env:path")
            && !seen_path_lines.insert(lower.clone())
        {
            continue;
        }

        if !trimmed.starts_with('#')
            && (lower.contains("update-module") || lower.contains("winget upgrade"))
        {
            output_lines.push(format!(
                "# Disabled blocking startup check by Sikat Cleaner: {}",
                raw_line
            ));
            continue;
        }

        output_lines.push(raw_line.to_string());
    }

    let mut result = output_lines.join("\r\n");
    if !result.ends_with('\n') {
        result.push_str("\r\n");
    }
    result
}

pub fn analyze_shell_profile() -> ShellProfileReport {
    let (shell_name, paths) = detect_powershell_profile();
    let Some((profile_path, backup_path)) = paths else {
        return ShellProfileReport {
            shell_name,
            profile_path: "$PROFILE".to_string(),
            exists: false,
            startup_ms: 0,
            bottlenecks: Vec::new(),
            duplicate_path_count: 0,
            can_auto_optimize: false,
            has_backup: false,
        };
    };

    let exists = profile_path.exists();
    let has_backup = backup_path.exists();
    let startup_ms = measure_powershell_startup_ms(&shell_name);

    let (bottlenecks, duplicate_path_count, can_auto_optimize) = if exists {
        match fs::read_to_string(&profile_path) {
            Ok(content) => inspect_ps_profile(&content),
            Err(_) => (Vec::new(), 0, false),
        }
    } else {
        (Vec::new(), 0, false)
    };

    ShellProfileReport {
        shell_name,
        profile_path: profile_path.to_string_lossy().to_string(),
        exists,
        startup_ms,
        bottlenecks,
        duplicate_path_count,
        can_auto_optimize,
        has_backup,
    }
}

pub fn optimize_shell_profile() -> Result<ShellProfileReport, String> {
    let (_, paths) = detect_powershell_profile();
    let (profile_path, backup_path) =
        paths.ok_or_else(|| "Could not locate PowerShell $PROFILE path.".to_string())?;
    if !profile_path.exists() {
        return Err("PowerShell $PROFILE file does not exist.".to_string());
    }

    let original = fs::read_to_string(&profile_path)
        .map_err(|e| format!("Failed to read PowerShell profile: {}", e))?;

    if !backup_path.exists() {
        fs::write(&backup_path, &original)
            .map_err(|e| format!("Failed to create profile backup: {}", e))?;
    }

    let optimized = rewrite_ps_profile_optimized(&original);
    fs::write(&profile_path, optimized)
        .map_err(|e| format!("Failed to write optimized PowerShell profile: {}", e))?;

    Ok(analyze_shell_profile())
}

pub fn restore_shell_profile() -> Result<ShellProfileReport, String> {
    let (_, paths) = detect_powershell_profile();
    let (profile_path, backup_path) =
        paths.ok_or_else(|| "Could not locate PowerShell $PROFILE path.".to_string())?;
    if !backup_path.exists() {
        return Err("No PowerShell profile backup file found.".to_string());
    }

    let backup_content = fs::read_to_string(&backup_path)
        .map_err(|e| format!("Failed to read backup: {}", e))?;
    fs::write(&profile_path, backup_content)
        .map_err(|e| format!("Failed to restore PowerShell profile: {}", e))?;
    let _ = fs::remove_file(&backup_path);

    Ok(analyze_shell_profile())
}
