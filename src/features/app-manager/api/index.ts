import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { safeInvoke } from "@/services/tauri";
import { AppItem, ScanSummary } from "@/types";

export const APPLICATIONS_QUERY_KEY = ["applications"] as const;
export const ORPHANED_LEFTOVERS_QUERY_KEY = ["orphaned-leftovers"] as const;

export function useApplicationsQuery(enabled: boolean = true) {
  return useQuery({
    queryKey: APPLICATIONS_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<AppItem[]>("scan_applications");
    },
    enabled,
    staleTime: 1000 * 60 * 5,
  });
}

export function useOrphanedLeftoversQuery(enabled: boolean = false) {
  return useQuery({
    queryKey: ORPHANED_LEFTOVERS_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<ScanSummary>("scan_orphaned_leftovers");
    },
    enabled,
    staleTime: 1000 * 60 * 3,
  });
}

export function useUninstallAppMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      appPath,
      leftoverPaths,
      uninstallCommand,
    }: {
      appPath: string;
      leftoverPaths: string[];
      uninstallCommand?: string | null;
    }) => {
      return await safeInvoke<void>("uninstall_app", {
        appPath,
        leftoverPaths,
        uninstallCommand: uninstallCommand ?? null,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: APPLICATIONS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ORPHANED_LEFTOVERS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ["system-junk"] });
      queryClient.invalidateQueries({ queryKey: ["smart-scan"] });
      queryClient.invalidateQueries({ queryKey: ["disk-stats"] });
    },
  });
}

export function useResetAppMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (leftoverPaths: string[]) => {
      return await safeInvoke<number>("reset_app", { leftoverPaths });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: APPLICATIONS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ["system-junk"] });
      queryClient.invalidateQueries({ queryKey: ["disk-stats"] });
    },
  });
}
