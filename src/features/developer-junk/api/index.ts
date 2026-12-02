import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { safeInvoke } from "@/services/tauriClient";
import {
  ScanSummary,
  CleanItem,
  RuntimeVersionItem,
  ShellProfileReport,
} from "@/types";

export const DEVELOPER_JUNK_QUERY_KEY = ["developer-junk"] as const;
export const DEV_WORKSPACES_QUERY_KEY = ["dev-workspaces"] as const;
export const PROJECT_BUILDS_QUERY_KEY = ["project-builds"] as const;
export const RUNTIME_VERSIONS_QUERY_KEY = ["runtime-versions"] as const;
export const SHELL_PROFILE_QUERY_KEY = ["shell-profile"] as const;

export function useDeveloperJunkQuery(enabled: boolean = true) {
  return useQuery({
    queryKey: DEVELOPER_JUNK_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<ScanSummary>("scan_developer_junk");
    },
    enabled,
    staleTime: 1000 * 60 * 3,
  });
}

export function useDevWorkspacesQuery() {
  return useQuery({
    queryKey: DEV_WORKSPACES_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<string[]>("detect_dev_workspaces");
    },
    staleTime: 1000 * 60 * 10,
  });
}

export function useProjectBuildsQuery(
  rootPath: string | undefined,
  artifactNames: string[],
  enabled: boolean = true
) {
  const sortedNames = [...artifactNames].sort().join(",");
  return useQuery({
    queryKey: [...PROJECT_BUILDS_QUERY_KEY, rootPath ?? "", sortedNames],
    queryFn: async () => {
      if (!rootPath) return [];
      return await safeInvoke<CleanItem[]>("scan_project_artifacts", {
        rootPath,
        artifactNames,
      });
    },
    enabled: enabled && Boolean(rootPath?.trim()) && artifactNames.length > 0,
    staleTime: 1000 * 60 * 3,
  });
}

export function useScanProjectArtifactsMutation() {
  return useMutation({
    mutationFn: async ({
      rootPath,
      artifactNames,
    }: {
      rootPath: string;
      artifactNames: string[];
    }) => {
      return await safeInvoke<CleanItem[]>("scan_project_artifacts", {
        rootPath,
        artifactNames,
      });
    },
  });
}

export function useRuntimeVersionsQuery(enabled: boolean = true) {
  return useQuery({
    queryKey: RUNTIME_VERSIONS_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<RuntimeVersionItem[]>("scan_runtime_versions");
    },
    enabled,
    staleTime: 1000 * 60 * 3,
  });
}

export function useShellProfileQuery(enabled: boolean = true) {
  return useQuery({
    queryKey: SHELL_PROFILE_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<ShellProfileReport>("analyze_shell_profile");
    },
    enabled,
    staleTime: 1000 * 60 * 2,
  });
}

export function useOptimizeShellMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      return await safeInvoke<ShellProfileReport>("optimize_shell_profile");
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(SHELL_PROFILE_QUERY_KEY, updated);
    },
  });
}

export function useRestoreShellMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      return await safeInvoke<ShellProfileReport>("restore_shell_profile");
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(SHELL_PROFILE_QUERY_KEY, updated);
    },
  });
}
