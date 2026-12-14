import React from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useQueryClient } from "@tanstack/react-query";
import { useAppStore } from "@/stores/useAppStore";
import {
  usePurgeMemoryMutation,
  useFlushDnsMutation,
} from "@/features/performance/api";
import { NavSection } from "@/types";

const VALID_SECTIONS = new Set<NavSection>([
  "smart-scan",
  "system-junk",
  "developer-junk",
  "duplicates",
  "privacy",
  "space-lens",
  "large-files",
  "app-manager",
  "startup-items",
  "performance",
  "optimize-repair",
]);

/**
 * Bridges native macOS menu bar events emitted from Rust (Tauri)
 * to the React UI state and TanStack Query cache.
 */
export function useNativeMenuEvents() {
  const queryClient = useQueryClient();
  const setSection = useAppStore((s) => s.setSection);
  const setShowUpdaterModal = useAppStore((s) => s.setShowUpdaterModal);
  const { mutate: purgeMemoryMutate } = usePurgeMemoryMutation();
  const { mutate: flushDnsMutate } = useFlushDnsMutation();

  React.useEffect(() => {
    let active = true;
    const unlisteners: UnlistenFn[] = [];

    const setup = async () => {
      try {
        const registered = await Promise.all([
          listen<string>("menu:navigate", (event) => {
            const target = event.payload as NavSection;
            if (VALID_SECTIONS.has(target)) {
              setSection(target);
            }
          }),
          listen("menu:check-updates", () => {
            setShowUpdaterModal(true);
          }),
          listen("menu:rescan", () => {
            void queryClient.invalidateQueries();
          }),
          listen("menu:run-smart-scan", () => {
            setSection("smart-scan");
            void queryClient.refetchQueries({ queryKey: ["smart-scan"] });
          }),
          listen("menu:purge-ram", () => {
            purgeMemoryMutate();
          }),
          listen("menu:flush-dns", () => {
            flushDnsMutate();
          }),
        ]);

        if (!active) {
          for (const unlisten of registered) {
            unlisten();
          }
          return;
        }
        unlisteners.push(...registered);
      } catch {
        // Safely ignore when running in a plain browser outside Tauri
      }
    };

    void setup();

    return () => {
      active = false;
      for (const unlisten of unlisteners) {
        unlisten();
      }
    };
  }, [queryClient, setSection, setShowUpdaterModal, purgeMemoryMutate, flushDnsMutate]);
}
