import { useQuery } from "@tanstack/react-query";
import { safeInvoke } from "@/services/tauriClient";
import { LargeFileItem, StorageOverview } from "@/types";

export const LARGE_FILES_ADVANCED_QUERY_KEY = ["large-files-advanced"] as const;
export const INSTALLERS_SWEEPER_QUERY_KEY = ["installers-sweeper"] as const;
export const STORAGE_OVERVIEW_QUERY_KEY = ["storage-overview"] as const;

export type LargeFileScope = "home" | "user_folders" | "downloads" | "custom";

export function useAdvancedLargeFilesQuery(
  scope: LargeFileScope,
  customDir: string,
  minSizeMb: number,
  enabled: boolean = true
) {
  const effectiveTarget =
    scope === "custom" && customDir.trim() ? customDir.trim() : undefined;
  const effectiveScope = scope === "custom" ? undefined : scope;

  return useQuery({
    queryKey: [
      ...LARGE_FILES_ADVANCED_QUERY_KEY,
      scope,
      effectiveTarget ?? "default",
      minSizeMb,
    ],
    queryFn: async () => {
      return await safeInvoke<LargeFileItem[]>("scan_large_files", {
        targetDir: effectiveTarget ?? null,
        minSizeMb,
        scope: effectiveScope ?? null,
      });
    },
    enabled: enabled && (scope !== "custom" || Boolean(effectiveTarget)),
    staleTime: 1000 * 60 * 3,
  });
}

export function useInstallersSweeperQuery(enabled: boolean = true) {
  return useQuery({
    queryKey: INSTALLERS_SWEEPER_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<LargeFileItem[]>("scan_installers_and_archives");
    },
    enabled,
    staleTime: 1000 * 60 * 3,
  });
}

export function useStorageOverviewQuery(enabled: boolean = true) {
  return useQuery({
    queryKey: STORAGE_OVERVIEW_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<StorageOverview>("scan_storage_overview");
    },
    enabled,
    staleTime: 1000 * 60 * 3,
  });
}
