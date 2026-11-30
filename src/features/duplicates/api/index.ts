import { useQuery } from "@tanstack/react-query";
import { safeInvoke } from "@/services/tauriClient";
import { DuplicateScanSummary } from "@/types";

export const DUPLICATES_QUERY_KEY = ["duplicates"] as const;

export function useDuplicatesQuery(
  targetDir?: string,
  minSizeMb: number = 1,
  enabled: boolean = true
) {
  return useQuery({
    queryKey: [...DUPLICATES_QUERY_KEY, targetDir, minSizeMb],
    queryFn: async () => {
      return await safeInvoke<DuplicateScanSummary>("scan_duplicates", {
        targetDir: targetDir || null,
        minSizeMb,
      });
    },
    enabled,
    staleTime: 1000 * 60 * 3,
  });
}
