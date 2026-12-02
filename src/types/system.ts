export interface MemoryStats {
  total_bytes: number;
  used_bytes: number;
  free_bytes: number;
  inactive_bytes: number;
  percentage_used: number;
  cpu_usage: number;
}

export interface DiskStats {
  total_bytes: number;
  available_bytes: number;
  used_bytes: number;
  mount_point: string;
  name: string;
  is_primary: boolean;
}

export interface ProcessInfo {
  pid: number;
  name: string;
  cpu_usage: number;
  memory_bytes: number;
  is_protected: boolean;
}

export interface AppResourceUsage {
  app_name: string;
  process_count: number;
  memory_bytes: number;
  cpu_usage: number;
  primary_pid: number;
  is_protected: boolean;
}

export interface SystemMonitorSnapshot {
  memory: MemoryStats;
  swap_total_bytes: number;
  swap_used_bytes: number;
  cpu_brand: string;
  cpu_cores: number;
  load_avg_1m: number;
  load_avg_5m: number;
  load_avg_15m: number;
  uptime_secs: number;
  os_version: string;
  host_name: string;
  net_rx_bytes_per_sec: number;
  net_tx_bytes_per_sec: number;
  top_processes: ProcessInfo[];
  top_apps: AppResourceUsage[];
}
