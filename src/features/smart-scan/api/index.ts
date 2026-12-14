import { useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { safeInvoke } from "@/services/tauri";
import { ScanSummary, CleanResult } from "@/types";

export const SMART_SCAN_QUERY_KEY = ["smart-scan"] as const;

const STORAGE_INVALIDATION_KEYS = [
  SMART_SCAN_QUERY_KEY,
  ["system-junk"],
  ["developer-junk"],
  ["duplicates"],
  ["privacy-traces"],
  ["folder-lens"],
  ["large-files"],
  ["large-files-advanced"],
  ["installers-sweeper"],
  ["storage-overview"],
  ["project-builds"],
  ["runtime-versions"],
  ["orphaned-leftovers"],
  ["system-data-xray"],
  ["memory-stats"],
  ["disk-stats"],
] as const;

/**
 * Centralized invalidation helper for all destructive cleanup/uninstall mutations
 * so cross-view storage caches never remain stale.
 */
export function invalidateStorageQueries(queryClient: QueryClient) {
  for (const queryKey of STORAGE_INVALIDATION_KEYS) {
    queryClient.invalidateQueries({ queryKey });
  }
}

export function useSmartScanQuery(enabled: boolean = false) {
  return useQuery({
    queryKey: SMART_SCAN_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<ScanSummary>("run_smart_scan");
    },
    enabled,
    staleTime: 1000 * 60 * 5, // 5 mins
  });
}

export function useCleanMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ paths, useTrash = false }: { paths: string[]; useTrash?: boolean }) => {
      return await safeInvoke<CleanResult>("clean_items", { paths, useTrash });
    },
    onSuccess: () => {
      invalidateStorageQueries(queryClient);
    },
  });
}
