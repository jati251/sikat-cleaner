import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { safeInvoke } from "@/services/tauri";
import {
  LightweightTweaksState,
  OptimizationReport,
  RepairActionResult,
  RepairTaskMeta,
  SystemDataXray,
} from "@/types";
import {
  DISK_STATS_QUERY_KEY,
  MEMORY_STATS_QUERY_KEY,
} from "@/features/performance/api";

export const BOTTLENECK_AUDIT_QUERY_KEY = ["bottleneck-audit"] as const;
export const REPAIR_TASKS_QUERY_KEY = ["repair-tasks"] as const;
export const SYSTEM_DATA_XRAY_QUERY_KEY = ["system-data-xray"] as const;

export function useBottleneckAuditQuery(enabled: boolean = true) {
  return useQuery({
    queryKey: BOTTLENECK_AUDIT_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<OptimizationReport>("run_bottleneck_audit");
    },
    enabled,
    staleTime: 1000 * 60 * 2,
  });
}

export function useApplyLightweightTweakMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      tweakId,
      enable,
    }: {
      tweakId: string;
      enable: boolean;
    }) => {
      return await safeInvoke<LightweightTweaksState>(
        "apply_lightweight_tweak",
        { tweakId, enable }
      );
    },
    onSuccess: (updatedTweaks) => {
      queryClient.setQueryData<OptimizationReport | undefined>(
        BOTTLENECK_AUDIT_QUERY_KEY,
        (prev) => (prev ? { ...prev, tweaks: updatedTweaks } : prev)
      );
      queryClient.invalidateQueries({ queryKey: BOTTLENECK_AUDIT_QUERY_KEY });
    },
  });
}

export function useApplyLightweightPresetMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (enableAll: boolean) => {
      return await safeInvoke<LightweightTweaksState>(
        "apply_lightweight_preset",
        { enableAll }
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: BOTTLENECK_AUDIT_QUERY_KEY });
    },
  });
}

export function useOpenSystemSettingsMutation() {
  return useMutation({
    mutationFn: async (pane: string) => {
      return await safeInvoke<void>("open_system_settings_pane", { pane });
    },
  });
}

export function useRepairTasksQuery(enabled: boolean = true) {
  return useQuery({
    queryKey: REPAIR_TASKS_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<RepairTaskMeta[]>("get_repair_tasks");
    },
    enabled,
    staleTime: Infinity,
  });
}

export function useRunRepairTaskMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (taskId: string) => {
      return await safeInvoke<RepairActionResult>("run_repair_task", {
        taskId,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: DISK_STATS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: SYSTEM_DATA_XRAY_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: BOTTLENECK_AUDIT_QUERY_KEY });
    },
  });
}

export function useRunSafeRepairBundleMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      return await safeInvoke<RepairActionResult>("run_safe_repair_bundle");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: DISK_STATS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: MEMORY_STATS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: SYSTEM_DATA_XRAY_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: BOTTLENECK_AUDIT_QUERY_KEY });
    },
  });
}

export function useSystemDataXrayQuery(enabled: boolean = true) {
  return useQuery({
    queryKey: SYSTEM_DATA_XRAY_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<SystemDataXray>("scan_system_data_xray");
    },
    enabled,
    staleTime: 1000 * 60 * 3,
  });
}
