import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { safeInvoke } from "@/services/tauriClient";
import {
  MemoryStats,
  DiskStats,
  SystemMonitorSnapshot,
  MacOptimizationReport,
  LightweightTweaksState,
} from "@/types";

export const MEMORY_STATS_QUERY_KEY = ["memory-stats"] as const;
export const DISK_STATS_QUERY_KEY = ["disk-stats"] as const;
export const SYSTEM_MONITOR_QUERY_KEY = ["system-monitor"] as const;
export const BOTTLENECK_AUDIT_QUERY_KEY = ["bottleneck-audit"] as const;

export function useSystemMonitorQuery() {
  return useQuery({
    queryKey: SYSTEM_MONITOR_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<SystemMonitorSnapshot>("get_system_monitor");
    },
    refetchInterval: 2000,
  });
}

export function useTerminateProcessMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (pid: number) => {
      return await safeInvoke<string>("terminate_process", { pid });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SYSTEM_MONITOR_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: MEMORY_STATS_QUERY_KEY });
    },
  });
}

export function useMemoryStatsQuery() {
  return useQuery({
    queryKey: MEMORY_STATS_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<MemoryStats>("get_memory_stats");
    },
    refetchInterval: 3000, // Poll memory every 3 seconds for live dashboard
  });
}

export function useDiskStatsQuery() {
  return useQuery({
    queryKey: DISK_STATS_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<DiskStats[]>("get_disk_stats");
    },
    refetchInterval: 15_000, // Keep free space fresh every 15s
    staleTime: 1000 * 10,
  });
}

export function usePurgeMemoryMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      return await safeInvoke<MemoryStats>("purge_memory");
    },
    onSuccess: (updatedStats) => {
      queryClient.setQueryData(MEMORY_STATS_QUERY_KEY, updatedStats);
    },
  });
}

export function useFlushDnsMutation() {
  return useMutation({
    mutationFn: async () => {
      return await safeInvoke<string>("flush_dns_cache");
    },
  });
}

export function useRebuildQuickLookMutation() {
  return useMutation({
    mutationFn: async () => {
      return await safeInvoke<string>("rebuild_quicklook_cache");
    },
  });
}

export function useClearFontCachesMutation() {
  return useMutation({
    mutationFn: async () => {
      return await safeInvoke<string>("clear_font_caches");
    },
  });
}

export function useRestartFinderMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      return await safeInvoke<string>("restart_finder");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: DISK_STATS_QUERY_KEY });
    },
  });
}

export function useBottleneckAuditQuery(enabled: boolean = true) {
  return useQuery({
    queryKey: BOTTLENECK_AUDIT_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<MacOptimizationReport>("run_bottleneck_audit");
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
      return await safeInvoke<LightweightTweaksState>("apply_lightweight_tweak", {
        tweakId,
        enable,
      });
    },
    onSuccess: (updatedTweaks) => {
      queryClient.setQueryData<MacOptimizationReport | undefined>(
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
