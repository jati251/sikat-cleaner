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
  const purgeMemory = usePurgeMemoryMutation();
  const flushDns = useFlushDnsMutation();

  const purgeRef = React.useRef(purgeMemory.mutate);
  const flushRef = React.useRef(flushDns.mutate);
  purgeRef.current = purgeMemory.mutate;
  flushRef.current = flushDns.mutate;

  React.useEffect(() => {
    let active = true;
    const unlisteners: UnlistenFn[] = [];

    const setup = async () => {
      try {
        const uNav = await listen<string>("menu:navigate", (event) => {
          const target = event.payload as NavSection;
          if (VALID_SECTIONS.has(target)) {
            setSection(target);
          }
        });
        if (!active) {
          uNav();
          return;
        }
        unlisteners.push(uNav);

        const uUpdates = await listen("menu:check-updates", () => {
          setShowUpdaterModal(true);
        });
        unlisteners.push(uUpdates);

        const uRescan = await listen("menu:rescan", () => {
          void queryClient.invalidateQueries();
        });
        unlisteners.push(uRescan);

        const uSmartScan = await listen("menu:run-smart-scan", () => {
          void queryClient.refetchQueries({ queryKey: ["smart-scan"] });
        });
        unlisteners.push(uSmartScan);

        const uPurge = await listen("menu:purge-ram", () => {
          purgeRef.current();
        });
        unlisteners.push(uPurge);

        const uFlush = await listen("menu:flush-dns", () => {
          flushRef.current();
        });
        unlisteners.push(uFlush);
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
  }, [queryClient, setSection, setShowUpdaterModal]);
}
