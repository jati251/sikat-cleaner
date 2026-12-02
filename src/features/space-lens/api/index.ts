import type React from "react";
import { useQuery } from "@tanstack/react-query";
import { safeInvoke } from "@/services/tauri";
import { LargeFileItem, LensFolderResponse } from "@/types";

export const LARGE_FILES_QUERY_KEY = ["large-files"] as const;
export const FOLDER_LENS_QUERY_KEY = ["folder-lens"] as const;
export const FULL_DISK_ACCESS_KEY = ["full-disk-access"] as const;

export function useLargeFilesQuery(
  targetDir?: string,
  minSizeMb: number = 50,
  enabled: boolean = true
) {
  return useQuery({
    queryKey: [...LARGE_FILES_QUERY_KEY, targetDir, minSizeMb],
    queryFn: async () => {
      return await safeInvoke<LargeFileItem[]>("scan_large_files", {
        targetDir: targetDir || null,
        minSizeMb,
      });
    },
    enabled,
    staleTime: 1000 * 60 * 3,
  });
}

export function useFolderLensQuery(
  targetPath?: string,
  enabled: boolean = true,
  forceRefreshRef?: React.MutableRefObject<boolean>
) {
  return useQuery({
    queryKey: [...FOLDER_LENS_QUERY_KEY, targetPath],
    queryFn: async () => {
      const forceRefresh = Boolean(forceRefreshRef?.current);
      if (forceRefreshRef) {
        forceRefreshRef.current = false;
      }
      return await safeInvoke<LensFolderResponse>("scan_folder_lens", {
        targetPath: targetPath || null,
        forceRefresh,
      });
    },
    enabled,
    staleTime: 1000 * 60 * 5,
  });
}

export function useFullDiskAccessQuery(enabled: boolean = true) {
  return useQuery({
    queryKey: FULL_DISK_ACCESS_KEY,
    queryFn: async () => {
      return await safeInvoke<boolean>("check_full_disk_access");
    },
    enabled,
    staleTime: 1000 * 30,
  });
}
