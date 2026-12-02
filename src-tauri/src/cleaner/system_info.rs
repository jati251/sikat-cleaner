use crate::models::{
    AppResourceUsage, DiskStats, MemoryStats, ProcessInfo, SystemMonitorSnapshot,
};
use std::collections::HashMap;
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use std::time::Instant;
use sysinfo::{Disks, Networks, Pid, ProcessesToUpdate, Signal, System};

struct MonitorState {
    sys: System,
    networks: Networks,
    last_net_sample: Instant,
}

static MONITOR_INSTANCE: OnceLock<Mutex<MonitorState>> = OnceLock::new();

fn get_monitor_instance() -> &'static Mutex<MonitorState> {
    MONITOR_INSTANCE.get_or_init(|| {
        let mut sys = System::new();
        sys.refresh_memory();
        sys.refresh_cpu_all();
        let networks = Networks::new_with_refreshed_list();
        Mutex::new(MonitorState {
            sys,
            networks,
            last_net_sample: Instant::now(),
        })
    })
}

fn build_memory_stats(sys: &System) -> MemoryStats {
    let total = sys.total_memory();
    let used = sys.used_memory();
    let free = sys.free_memory();
    let available = sys.available_memory();
    let inactive = available.saturating_sub(free);

    let percentage = if total > 0 {
        (used as f64 / total as f64) * 100.0
    } else {
        0.0
    };

    let cpu_usage = sys.global_cpu_usage();

    MemoryStats {
        total_bytes: total,
        used_bytes: used,
        free_bytes: free,
        inactive_bytes: inactive,
        percentage_used: percentage,
        cpu_usage,
    }
}

pub fn get_memory_stats() -> MemoryStats {
    let mutex = get_monitor_instance();
    let mut state = mutex.lock().unwrap_or_else(|e| e.into_inner());
    state.sys.refresh_memory();
    state.sys.refresh_cpu_all();
    build_memory_stats(&state.sys)
}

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

fn is_protected_process(pid: u32, name: &str) -> bool {
    if pid <= 1 || pid == std::process::id() {
        return true;
    }
    let lower = name.to_lowercase();
    PROTECTED_PROCESS_NAMES.iter().any(|p| lower == *p)
}

pub fn get_system_monitor() -> SystemMonitorSnapshot {
    let mutex = get_monitor_instance();
    let mut state = mutex.lock().unwrap_or_else(|e| e.into_inner());

    state.sys.refresh_memory();
    state.sys.refresh_cpu_all();
    state
        .sys
        .refresh_processes(ProcessesToUpdate::All, true);

    // Network throughput calculation
    state.networks.refresh(true);
    let elapsed_secs = state.last_net_sample.elapsed().as_secs_f64().max(0.2);
    state.last_net_sample = Instant::now();

    let mut total_rx: u64 = 0;
    let mut total_tx: u64 = 0;
    for (_iface, data) in state.networks.iter() {
        total_rx = total_rx.saturating_add(data.received());
        total_tx = total_tx.saturating_add(data.transmitted());
    }
    let net_rx_bytes_per_sec = (total_rx as f64 / elapsed_secs) as u64;
    let net_tx_bytes_per_sec = (total_tx as f64 / elapsed_secs) as u64;

    let memory = build_memory_stats(&state.sys);
    let swap_total_bytes = state.sys.total_swap();
    let swap_used_bytes = state.sys.used_swap();

    let cpu_brand = state
        .sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Apple Silicon / macOS CPU".to_string());
    let cpu_cores = state.sys.cpus().len();

    let load = System::load_average();
    let uptime_secs = System::uptime();
    let os_version = System::long_os_version().unwrap_or_else(|| "macOS".to_string());
    let host_name = System::host_name().unwrap_or_else(|| "Mac".to_string());

    let mut procs: Vec<ProcessInfo> = Vec::new();
    let mut app_groups: HashMap<String, AppResourceUsage> = HashMap::new();

    for (pid, proc_item) in state.sys.processes() {
        let pid_u32 = pid.as_u32();
        let name = proc_item.name().to_string_lossy().to_string();
        let mem = proc_item.memory();
        let cpu = proc_item.cpu_usage();
        let is_protected = is_protected_process(pid_u32, &name);

        // Group helper processes into parent .app bundle when executable resides inside *.app
        let group_name = proc_item
            .exe()
            .and_then(|exe_path| {
                let exe_str = exe_path.to_string_lossy();
                let app_idx = exe_str.find(".app/")?;
                let prefix = &exe_str[..app_idx + 4];
                prefix.rsplit('/').next().map(|s| s.to_string())
            })
            .unwrap_or_else(|| name.clone());

        let entry = app_groups
            .entry(group_name.clone())
            .or_insert_with(|| AppResourceUsage {
                app_name: group_name,
                process_count: 0,
                memory_bytes: 0,
                cpu_usage: 0.0,
                primary_pid: pid_u32,
                is_protected,
            });
        entry.process_count += 1;
        entry.memory_bytes = entry.memory_bytes.saturating_add(mem);
        entry.cpu_usage += cpu;
        entry.is_protected = entry.is_protected || is_protected;
        // Prefer the main (non-Helper) process PID as primary_pid for Quit actions
        if !name.to_lowercase().contains("helper") && !name.to_lowercase().contains("renderer") {
            entry.primary_pid = pid_u32;
        }

        procs.push(ProcessInfo {
            pid: pid_u32,
            name,
            cpu_usage: cpu,
            memory_bytes: mem,
            is_protected,
        });
    }

    // Sort by memory descending and keep top 25 heavy consumers
    procs.sort_by_key(|p| std::cmp::Reverse(p.memory_bytes));
    procs.truncate(25);

    let mut top_apps: Vec<AppResourceUsage> = app_groups.into_values().collect();
    top_apps.sort_by_key(|a| std::cmp::Reverse(a.memory_bytes));
    top_apps.truncate(20);

    SystemMonitorSnapshot {
        memory,
        swap_total_bytes,
        swap_used_bytes,
        cpu_brand,
        cpu_cores,
        load_avg_1m: load.one,
        load_avg_5m: load.five,
        load_avg_15m: load.fifteen,
        uptime_secs,
        os_version,
        host_name,
        net_rx_bytes_per_sec,
        net_tx_bytes_per_sec,
        top_processes: procs,
        top_apps,
    }
}

/// Safely send SIGTERM to a non-system process by PID
pub fn terminate_process(pid: u32) -> Result<String, String> {
    if pid <= 1 || pid == std::process::id() {
        return Err("Safety guard: Cannot terminate protected system or self process.".to_string());
    }

    let mutex = get_monitor_instance();
    let mut state = mutex.lock().unwrap_or_else(|e| e.into_inner());
    let target_pid = Pid::from_u32(pid);
    state
        .sys
        .refresh_processes(ProcessesToUpdate::Some(&[target_pid]), true);

    let process = state
        .sys
        .process(target_pid)
        .ok_or_else(|| format!("Process PID {} is no longer running.", pid))?;

    let name = process.name().to_string_lossy().to_string();
    if is_protected_process(pid, &name) {
        return Err(format!(
            "Safety guard: Refusing to terminate critical macOS process '{}'.",
            name
        ));
    }

    if process.kill_with(Signal::Term).unwrap_or(false) {
        Ok(format!("Sent quit signal to '{}' (PID {}).", name, pid))
    } else {
        Err(format!(
            "Failed to quit '{}' (PID {}). It may require administrator privileges.",
            name, pid
        ))
    }
}

pub fn get_disk_stats() -> Vec<DiskStats> {
    let disks = Disks::new_with_refreshed_list();
    let mut results = Vec::new();

    for disk in disks.list() {
        let mount_point = disk.mount_point().to_string_lossy().to_string();
        if mount_point == "/" || mount_point.starts_with("/Volumes") {
            let total = disk.total_space();
            let available = disk.available_space();
            let used = total.saturating_sub(available);
            let name = disk.name().to_string_lossy().to_string();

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
            });
        }
    }

    results.sort_by_key(|d| if d.mount_point == "/" { 0 } else { 1 });

    results
}

/// Run macOS purge command to safely release inactive memory cache.
pub fn purge_memory() -> Result<MemoryStats, String> {
    let out = Command::new("/usr/sbin/purge")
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

/// Flush macOS DNS cache
pub fn flush_dns_cache() -> Result<String, String> {
    let out = Command::new("dscacheutil")
        .arg("-flushcache")
        .output()
        .map_err(|e| e.to_string())?;

    if out.status.success() {
        let _ = Command::new("killall")
            .args(["-HUP", "mDNSResponder"])
            .output();

        Ok("DNS cache flushed successfully".to_string())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).to_string())
    }
}

/// Reset and rebuild macOS QuickLook preview & thumbnail caches
pub fn rebuild_quicklook_cache() -> Result<String, String> {
    let _ = Command::new("qlmanage").arg("-r").output();
    let out = Command::new("qlmanage")
        .args(["-r", "cache"])
        .output()
        .map_err(|e| e.to_string())?;

    if out.status.success() {
        Ok("QuickLook thumbnail cache rebuilt successfully".to_string())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).to_string())
    }
}

/// Clear user-level macOS font caches (atsutil databases -removeUser)
pub fn clear_font_caches() -> Result<String, String> {
    let out = Command::new("atsutil")
        .args(["databases", "-removeUser"])
        .output()
        .map_err(|e| e.to_string())?;

    if out.status.success() {
        Ok("User font caches cleared successfully".to_string())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).to_string())
    }
}

/// Safely relaunch macOS Finder to refresh UI & cached volume sizes
pub fn restart_finder() -> Result<String, String> {
    let out = Command::new("killall")
        .arg("Finder")
        .output()
        .map_err(|e| e.to_string())?;

    if out.status.success() {
        Ok("Finder restarted successfully".to_string())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).to_string())
    }
}

/// Reveal item in macOS Finder
pub fn reveal_in_finder(path: &str) -> Result<(), String> {
    Command::new("open")
        .args(["-R", path])
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Check if the application currently has macOS Full Disk Access (FDA)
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

/// Open macOS System Settings directly to Privacy & Security -> Full Disk Access
pub fn open_full_disk_access_settings() -> Result<(), String> {
    Command::new("open")
        .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles")
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_disk_stats() {
        let stats = get_disk_stats();
        assert!(!stats.is_empty());
        assert_eq!(stats[0].mount_point, "/");
    }

    #[test]
    fn test_system_monitor_snapshot() {
        let snap = get_system_monitor();
        assert!(snap.memory.total_bytes > 0);
        assert!(snap.cpu_cores > 0);
        assert!(!snap.top_processes.is_empty());
    }
}
