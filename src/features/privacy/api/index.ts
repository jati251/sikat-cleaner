import { useQuery } from "@tanstack/react-query";
import { safeInvoke } from "@/services/tauriClient";
import { ScanSummary } from "@/types";

export const PRIVACY_TRACES_QUERY_KEY = ["privacy-traces"] as const;

export function usePrivacyTracesQuery(enabled: boolean = true) {
  return useQuery({
    queryKey: PRIVACY_TRACES_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<ScanSummary>("scan_privacy_traces");
    },
    enabled,
    staleTime: 1000 * 60 * 3,
  });
}
