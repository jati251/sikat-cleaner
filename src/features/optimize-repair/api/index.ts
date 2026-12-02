import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { safeInvoke } from "@/services/tauriClient";
import { RepairActionResult, SystemDataXray } from "@/types";
import {
  DISK_STATS_QUERY_KEY,
  MEMORY_STATS_QUERY_KEY,
  BOTTLENECK_AUDIT_QUERY_KEY,
} from "@/features/performance/api";

export const SYSTEM_DATA_XRAY_QUERY_KEY = ["system-data-xray"] as const;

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

export function useThinApfsSnapshotsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      return await safeInvoke<RepairActionResult>("thin_apfs_snapshots");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: DISK_STATS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: SYSTEM_DATA_XRAY_QUERY_KEY });
    },
  });
}

export function useRebuildLaunchServicesMutation() {
  return useMutation({
    mutationFn: async () => {
      return await safeInvoke<RepairActionResult>("rebuild_launch_services");
    },
  });
}

export function useRebuildSpotlightMutation() {
  return useMutation({
    mutationFn: async () => {
      return await safeInvoke<RepairActionResult>("rebuild_spotlight_index");
    },
  });
}

export function useRestartCoreAudioMutation() {
  return useMutation({
    mutationFn: async () => {
      return await safeInvoke<RepairActionResult>("restart_core_audio");
    },
  });
}

export function useRestartBluetoothMutation() {
  return useMutation({
    mutationFn: async () => {
      return await safeInvoke<RepairActionResult>("restart_bluetooth");
    },
  });
}

export function useVerifyBootDiskMutation() {
  return useMutation({
    mutationFn: async () => {
      return await safeInvoke<RepairActionResult>("verify_boot_disk");
    },
  });
}
