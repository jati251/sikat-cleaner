export interface BottleneckIssue {
  id: string;
  severity: "critical" | "warning" | "info";
  category:
    | "storage"
    | "memory"
    | "cpu"
    | "power"
    | "rosetta"
    | "startup"
    | "visual";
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

export interface TweakItem {
  id: string;
  label: string;
  description: string;
  enabled: boolean;
  requires_admin: boolean;
  included_in_preset: boolean;
}

export interface LightweightTweaksState {
  items: TweakItem[];
  preset_active: boolean;
  partial_notice?: string | null;
}

export interface OptimizationReport {
  health_score: number;
  issues: BottleneckIssue[];
  battery?: BatteryHealth | null;
  power_assertions: PowerAssertionInfo[];
  rosetta_apps: RosettaAppInfo[];
  tweaks: LightweightTweaksState;
  orphan_startup_count: number;
  crash_loop_count: number;
  running_services_count: number;
}

export interface ShellBottleneck {
  id: string;
  line_number?: number | null;
  severity: "high" | "medium" | "low";
  title: string;
  detail: string;
}

export interface ShellProfileReport {
  shell_name: string;
  profile_path: string;
  exists: boolean;
  startup_ms: number;
  bottlenecks: ShellBottleneck[];
  duplicate_path_count: number;
  can_auto_optimize: boolean;
  has_backup: boolean;
}

export interface SystemDataBucket {
  id: string;
  title: string;
  path: string;
  size_bytes: number;
  color: "purple" | "cyan" | "rose" | "amber" | "emerald";
  icon: string;
  tip: string;
  settings_pane?: string | null;
  settings_label?: string | null;
}

export interface SystemDataSnapshotInfo {
  title: string;
  empty_message: string;
  action_label?: string | null;
  action_id?: string | null;
  items: string[];
}

export interface SystemDataXray {
  total_accounted_bytes: number;
  subtitle: string;
  storage_settings_label: string;
  snapshots?: SystemDataSnapshotInfo | null;
  buckets: SystemDataBucket[];
}

export interface RepairTaskMeta {
  id: string;
  title: string;
  description: string;
  action_label: string;
  requires_admin: boolean;
  icon: string;
  color: "cyan" | "purple" | "emerald" | "blue" | "amber" | "sky";
  progress_stage: string;
}

export interface RepairActionResult {
  success: boolean;
  title: string;
  summary: string;
  details: string[];
}
