import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { safeInvoke } from "@/services/tauri";
import { MemoryStats, DiskStats, SystemMonitorSnapshot } from "@/types";

export const MEMORY_STATS_QUERY_KEY = ["memory-stats"] as const;
export const DISK_STATS_QUERY_KEY = ["disk-stats"] as const;
export const SYSTEM_MONITOR_QUERY_KEY = ["system-monitor"] as const;

function adaptiveInterval(activeMs: number): number | false {
  if (typeof document === "undefined") return activeMs;
  if (document.visibilityState === "hidden") return false;
  return document.hasFocus() ? activeMs : activeMs * 3;
}

export function useSystemMonitorQuery() {
  return useQuery({
    queryKey: SYSTEM_MONITOR_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<SystemMonitorSnapshot>("get_system_monitor");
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
      return await safeInvoke<MemoryStats>("get_memory_stats");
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
