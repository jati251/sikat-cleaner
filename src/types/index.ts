export type NavSection =
  | "smart-scan"
  | "system-junk"
  | "developer-junk"
  | "duplicates"
  | "privacy"
  | "space-lens"
  | "large-files"
  | "app-manager"
  | "performance"
  | "optimize-repair"
  | "startup-items";

export interface CleanItem {
  id: string;
  title: string;
  category: string;
  path: string;
  size_bytes: number;
  is_safe_to_delete: boolean;
  description: string;
  icon?: string;
  selected?: boolean;
}

export interface CategorySummary {
  category: string;
  total_bytes: number;
  count: number;
  items: CleanItem[];
}

export interface ScanSummary {
  total_items: number;
  total_bytes: number;
  categories: Record<string, CategorySummary>;
  items: CleanItem[];
}

export interface CleanResult {
  success: boolean;
  reclaimed_bytes: number;
  deleted_count: number;
  failed_items: string[];
}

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
}

export interface AppItem {
  id: string;
  name: string;
  bundle_id: string;
  app_path: string;
  app_size: number;
  leftovers_size: number;
  total_size: number;
  leftover_paths: string[];
  version: string;
  icon?: string;
}

export interface StartupItem {
  id: string;
  name: string;
  path: string;
  label: string;
  scope: "User" | "System";
  is_enabled: boolean;
  program_path?: string | null;
  is_orphan: boolean;
  is_running: boolean;
  last_exit_status?: number | null;
}

export interface BrewServiceItem {
  name: string;
  status: string;
  user?: string | null;
  plist_path?: string | null;
  is_running: boolean;
}

export interface BackgroundExtensionItem {
  id: string;
  kind: "audio_driver" | "privileged_helper" | "network_extension";
  name: string;
  identifier: string;
  path?: string | null;
  status: string;
  is_orphan: boolean;
  can_delete: boolean;
}

export interface RuntimeVersionItem {
  id: string;
  manager: "nvm" | "rustup" | "sdkman";
  name: string;
  path: string;
  size_bytes: number;
  is_active: boolean;
}

export interface LargeFileItem {
  id: string;
  name: string;
  path: string;
  size_bytes: number;
  extension: string;
  last_modified: number;
  file_type: "video" | "archive" | "document" | "disk_image" | "audio" | "code" | "other";
}

export interface StorageBucket {
  id: string;
  name: string;
  path: string;
  size_bytes: number;
  category: "apps" | "projects" | "library" | "downloads" | "media" | "dev_hidden" | "other";
  is_dir: boolean;
}

export interface StorageOverview {
  total_scanned_bytes: number;
  disk_total_bytes: number;
  disk_used_bytes: number;
  disk_available_bytes: number;
  buckets: StorageBucket[];
}

export interface LensNode {
  id: string;
  name: string;
  path: string;
  is_dir: boolean;
  size_bytes: number;
  item_count?: number;
  extension?: string;
  file_type: "folder" | "video" | "archive" | "document" | "disk_image" | "audio" | "code" | "other";
  last_modified: number;
  is_protected?: boolean;
}

export interface LensFolderResponse {
  current_path: string;
  current_name: string;
  parent_path?: string | null;
  total_bytes: number;
  children: LensNode[];
  permission_denied?: boolean;
  error_message?: string | null;
  skipped_count?: number;
  disk_total_bytes?: number | null;
  disk_used_bytes?: number | null;
}

export interface DuplicateFile {
  id: string;
  name: string;
  path: string;
  size_bytes: number;
  last_modified: number;
  extension: string;
  file_type: string;
}

export interface DuplicateGroup {
  hash: string;
  size_bytes: number;
  wasted_bytes: number;
  files: DuplicateFile[];
}

export interface DuplicateScanSummary {
  total_groups: number;
  total_duplicate_files: number;
  total_wasted_bytes: number;
  groups: DuplicateGroup[];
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

export interface BottleneckIssue {
  id: string;
  severity: "critical" | "warning" | "info";
  category: "storage" | "memory" | "cpu" | "power" | "rosetta" | "startup" | "visual";
  title: string;
  detail: string;
  recommendation: string;
  action_type?: string | null;
}

export interface BatteryHealth {
  cycle_count?: number | null;
  max_capacity_pct?: number | null;
  condition: string;
  charge_pct?: number | null;
  power_source: string;
}

export interface PowerAssertionInfo {
  pid: number;
  process_name: string;
  assertion_type: string;
  reason: string;
}

export interface RosettaAppInfo {
  name: string;
  path: string;
  size_bytes: number;
  arch: string;
}

export interface LightweightTweaksState {
  reduce_motion: boolean;
  reduce_transparency: boolean;
  disable_window_animations: boolean;
  instant_dock: boolean;
  power_nap_enabled: boolean;
  low_power_mode_battery: boolean;
  spotlight_indexing_enabled: boolean;
}

export interface MacOptimizationReport {
  health_score: number;
  issues: BottleneckIssue[];
  battery?: BatteryHealth | null;
  power_assertions: PowerAssertionInfo[];
  rosetta_apps: RosettaAppInfo[];
  tweaks: LightweightTweaksState;
  orphan_startup_count: number;
  crash_loop_count: number;
  running_brew_services: number;
}

export interface ShellBottleneck {
  id: string;
  line_number?: number | null;
  severity: "high" | "medium" | "low";
  title: string;
  detail: string;
}

export interface ShellProfileReport {
  zshrc_path: string;
  exists: boolean;
  startup_ms: number;
  bottlenecks: ShellBottleneck[];
  duplicate_path_count: number;
  can_auto_optimize: boolean;
  has_backup: boolean;
}

export interface SystemDataXray {
  apfs_snapshots: string[];
  swap_vm_bytes: number;
  var_folders_bytes: number;
  system_assets_bytes: number;
  system_logs_bytes: number;
  core_simulator_bytes: number;
  total_accounted_bytes: number;
}

export interface RepairActionResult {
  success: boolean;
  title: string;
  summary: string;
  details: string[];
}
