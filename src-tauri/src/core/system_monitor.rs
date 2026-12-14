use crate::models::{
    AppResourceUsage, DiskStats, MemoryStats, ProcessInfo, SystemMonitorSnapshot,
};
use crate::platform;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Instant;
use sysinfo::{
    Disks, Networks, Pid, ProcessRefreshKind, ProcessesToUpdate, Signal, System, UpdateKind,
};

struct MonitorState {
    sys: System,
    networks: Networks,
    last_net_sample: Instant,
    cpu_brand: String,
    cpu_cores: usize,
    os_version: String,
    host_name: String,
}

static MONITOR_INSTANCE: OnceLock<Mutex<MonitorState>> = OnceLock::new();

fn get_monitor_instance() -> &'static Mutex<MonitorState> {
    MONITOR_INSTANCE.get_or_init(|| {
        let mut sys = System::new();
        sys.refresh_memory();
        sys.refresh_cpu_all();
        let networks = Networks::new_with_refreshed_list();
        let cpu_brand = sys
            .cpus()
            .first()
            .map(|c| c.brand().trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(platform::system_info::default_cpu_brand);
        let cpu_cores = sys.cpus().len();
        let os_version = System::long_os_version()
            .unwrap_or_else(|| platform::capabilities::get_platform_info().os_label);
        let host_name = System::host_name()
            .unwrap_or_else(|| platform::capabilities::get_platform_info().device_noun);
        Mutex::new(MonitorState {
            sys,
            networks,
            last_net_sample: Instant::now(),
            cpu_brand,
            cpu_cores,
            os_version,
            host_name,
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

fn is_protected_process(pid: u32, name: &str) -> bool {
    if pid <= 4 || pid == std::process::id() {
        return true;
    }
    platform::system_info::is_os_protected_process(name)
}

pub fn get_system_monitor() -> SystemMonitorSnapshot {
    let mutex = get_monitor_instance();
    let mut state = mutex.lock().unwrap_or_else(|e| e.into_inner());

    state.sys.refresh_memory();
    state.sys.refresh_cpu_all();
    state.sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing()
            .with_memory()
            .with_cpu()
            .with_exe(UpdateKind::OnlyIfNotSet),
    );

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

    let cpu_brand = state.cpu_brand.clone();
    let cpu_cores = state.cpu_cores;

    let load = System::load_average();
    let uptime_secs = System::uptime();
    let os_version = state.os_version.clone();
    let host_name = state.host_name.clone();

    let proc_count = state.sys.processes().len();
    let mut procs: Vec<ProcessInfo> = Vec::with_capacity(proc_count);
    // Track (AppResourceUsage, has_non_helper_primary) for deterministic primary_pid selection
    let mut app_groups: HashMap<String, (AppResourceUsage, bool)> =
        HashMap::with_capacity(proc_count / 3 + 16);

    for (pid, proc_item) in state.sys.processes() {
        let pid_u32 = pid.as_u32();
        let name = proc_item.name().to_string_lossy().to_string();
        let mem = proc_item.memory();
        let cpu = proc_item.cpu_usage();
        let is_protected = is_protected_process(pid_u32, &name);

        let group_name = platform::system_info::resolve_process_app_group(proc_item.exe(), &name);
        let lower_name = name.to_lowercase();
        let is_primary_candidate =
            !lower_name.contains("helper") && !lower_name.contains("renderer");

        let (entry, has_primary) =
            app_groups.entry(group_name.clone()).or_insert_with(|| {
                (
                    AppResourceUsage {
                        app_name: group_name,
                        process_count: 0,
                        memory_bytes: 0,
                        cpu_usage: 0.0,
                        primary_pid: pid_u32,
                        is_protected,
                    },
                    is_primary_candidate,
                )
            });
        entry.process_count += 1;
        entry.memory_bytes = entry.memory_bytes.saturating_add(mem);
        entry.cpu_usage += cpu;
        entry.is_protected = entry.is_protected || is_protected;

        // Deterministic primary_pid: prefer lowest-PID non-helper process; fall back to lowest PID overall
        if is_primary_candidate {
            if !*has_primary || pid_u32 < entry.primary_pid {
                entry.primary_pid = pid_u32;
                *has_primary = true;
            }
        } else if !*has_primary && pid_u32 < entry.primary_pid {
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

    // Release the global monitor lock before sorting and truncating
    drop(state);

    if procs.len() > 25 {
        procs.select_nth_unstable_by_key(25, |p| std::cmp::Reverse(p.memory_bytes));
        procs.truncate(25);
    }
    procs.sort_by_key(|p| std::cmp::Reverse(p.memory_bytes));

    let mut top_apps: Vec<AppResourceUsage> = app_groups.into_values().map(|(a, _)| a).collect();
    if top_apps.len() > 20 {
        top_apps.select_nth_unstable_by_key(20, |a| std::cmp::Reverse(a.memory_bytes));
        top_apps.truncate(20);
    }
    top_apps.sort_by_key(|a| std::cmp::Reverse(a.memory_bytes));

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

/// Safely terminate a non-system process by PID (SIGTERM on Unix, TerminateProcess on Windows).
pub fn terminate_process(pid: u32) -> Result<String, String> {
    if pid <= 4 || pid == std::process::id() {
        return Err("Safety guard: Cannot terminate protected system or self process.".to_string());
    }

    let mutex = get_monitor_instance();
    let mut state = mutex.lock().unwrap_or_else(|e| e.into_inner());
    let target_pid = Pid::from_u32(pid);
    state.sys.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[target_pid]),
        true,
        ProcessRefreshKind::nothing(),
    );

    let process = state
        .sys
        .process(target_pid)
        .ok_or_else(|| format!("Process PID {} is no longer running.", pid))?;

    let name = process.name().to_string_lossy().to_string();
    if is_protected_process(pid, &name) {
        return Err(format!(
            "Safety guard: Refusing to terminate critical system process '{}'.",
            name
        ));
    }

    // On Unix use graceful SIGTERM; on Windows Signal::Term falls back to kill() if unsupported.
    let terminated = process
        .kill_with(Signal::Term)
        .unwrap_or_else(|| process.kill());

    if terminated {
        Ok(format!("Sent quit signal to '{}' (PID {}).", name, pid))
    } else {
        Err(format!(
            "Failed to quit '{}' (PID {}). It may require administrator privileges.",
            name, pid,
        ))
    }
}

pub fn get_disk_stats() -> Vec<DiskStats> {
    let disks = Disks::new_with_refreshed_list();
    platform::system_info::collect_disk_stats(&disks)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_disk_stats_non_empty() {
        let stats = get_disk_stats();
        assert!(!stats.is_empty());
    }

    #[test]
    fn test_system_monitor_snapshot() {
        let snap = get_system_monitor();
        assert!(snap.memory.total_bytes > 0);
        assert!(snap.cpu_cores > 0);
        assert!(!snap.top_processes.is_empty());
    }
}
