import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { safeInvoke } from "@/services/tauri";
import {
  StartupItem,
  BackgroundServiceItem,
  BackgroundExtensionItem,
} from "@/types";

export const STARTUP_ITEMS_QUERY_KEY = ["startup-items"] as const;
export const BACKGROUND_SERVICES_QUERY_KEY = ["background-services"] as const;
export const BACKGROUND_EXTENSIONS_QUERY_KEY = [
  "background-extensions",
] as const;

export function useStartupItemsQuery() {
  return useQuery({
    queryKey: STARTUP_ITEMS_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<StartupItem[]>("scan_startup_items");
    },
    staleTime: 1000 * 60 * 3,
  });
}

export function useToggleStartupItemMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ path, enable }: { path: string; enable: boolean }) => {
      return await safeInvoke<void>("toggle_startup_item", { path, enable });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: STARTUP_ITEMS_QUERY_KEY });
    },
  });
}

export function useRemoveStartupItemMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (path: string) => {
      return await safeInvoke<void>("remove_startup_item", { path });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: STARTUP_ITEMS_QUERY_KEY });
    },
  });
}

export function useBackgroundServicesQuery(enabled: boolean = true) {
  return useQuery({
    queryKey: BACKGROUND_SERVICES_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<BackgroundServiceItem[]>(
        "scan_background_services"
      );
    },
    enabled,
    staleTime: 1000 * 60 * 2,
  });
}

export function useToggleBackgroundServiceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, start }: { name: string; start: boolean }) => {
      return await safeInvoke<string>("toggle_background_service", {
        name,
        start,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: BACKGROUND_SERVICES_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: STARTUP_ITEMS_QUERY_KEY });
    },
  });
}

export function useBackgroundExtensionsQuery(enabled: boolean = true) {
  return useQuery({
    queryKey: BACKGROUND_EXTENSIONS_QUERY_KEY,
    queryFn: async () => {
      return await safeInvoke<BackgroundExtensionItem[]>(
        "scan_background_extensions"
      );
    },
    enabled,
    staleTime: 1000 * 60 * 3,
  });
}

export function useRemoveBackgroundExtensionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (path: string) => {
      return await safeInvoke<void>("remove_background_extension", { path });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: BACKGROUND_EXTENSIONS_QUERY_KEY,
      });
    },
  });
}
