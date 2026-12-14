import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { safeInvoke } from "@/services/tauri";
import { MemoryStats, DiskStats, SystemMonitorSnapshot } from "@/types";

export const MEMORY_STATS_QUERY_KEY = ["memory-stats"] as const;
export const DISK_STATS_QUERY_KEY = ["disk-stats"] as const;
export const SYSTEM_MONITOR_QUERY_KEY = ["system-monitor"] as const;

export const TELEMETRY_HISTORY_LIMIT = 24;
let cpuHistoryBuf: number[] = [];
let ramHistoryBuf: number[] = [];

function recordTelemetrySample(mem: MemoryStats) {
  cpuHistoryBuf = [...cpuHistoryBuf.slice(-(TELEMETRY_HISTORY_LIMIT - 1)), mem.cpu_usage];
  ramHistoryBuf = [...ramHistoryBuf.slice(-(TELEMETRY_HISTORY_LIMIT - 1)), mem.percentage_used];
}

export function getTelemetryHistory(): { cpu: number[]; ram: number[] } {
  return { cpu: cpuHistoryBuf, ram: ramHistoryBuf };
}

/**
 * Returns a slower polling interval when the window is unfocused.
 * Never returns `false` on hidden visibility — TanStack Query's
 * `refetchIntervalInBackground: false` pauses and resumes polling automatically.
 */
function adaptiveInterval(activeMs: number): number {
  if (typeof document === "undefined") return activeMs;
  return document.hasFocus() ? activeMs : activeMs * 3;
}

export function useSystemMonitorQuery() {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: SYSTEM_MONITOR_QUERY_KEY,
    queryFn: async () => {
      const snapshot = await safeInvoke<SystemMonitorSnapshot>("get_system_monitor");
      recordTelemetrySample(snapshot.memory);
      // Keep shared memory-stats cache fresh so sidebar/footer stay in sync
      queryClient.setQueryData(MEMORY_STATS_QUERY_KEY, snapshot.memory);
      return snapshot;
    },
    refetchInterval: () => adaptiveInterval(2000),
    refetchIntervalInBackground: false,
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
      const stats = await safeInvoke<MemoryStats>("get_memory_stats");
      recordTelemetrySample(stats);
      return stats;
    },
    refetchInterval: () => adaptiveInterval(3000),
    refetchIntervalInBackground: false,
  });
}

export function useDiskStatsQuery() {
  return useQuery({
    queryKey: DISK_STATS_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<DiskStats[]>("get_disk_stats");
    },
    refetchInterval: () => adaptiveInterval(15_000),
    refetchIntervalInBackground: false,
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
      recordTelemetrySample(updatedStats);
      queryClient.setQueryData(MEMORY_STATS_QUERY_KEY, updatedStats);
      queryClient.invalidateQueries({ queryKey: SYSTEM_MONITOR_QUERY_KEY });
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

export function useRebuildPreviewCacheMutation() {
  return useMutation({
    mutationFn: async () => {
      return await safeInvoke<string>("rebuild_preview_cache");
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

export function useRestartFileManagerMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      return await safeInvoke<string>("restart_file_manager");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: DISK_STATS_QUERY_KEY });
    },
  });
}
