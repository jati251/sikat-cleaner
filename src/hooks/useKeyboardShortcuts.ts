import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatform } from "@/context/PlatformContext";
import type { NavSection } from "@/types";

const DIGIT_TO_SECTION: Record<string, NavSection> = {
  "1": "smart-scan",
  "2": "system-junk",
  "3": "developer-junk",
  "4": "duplicates",
  "5": "privacy",
  "6": "space-lens",
  "7": "app-manager",
  "8": "startup-items",
  "9": "performance",
  "0": "optimize-repair",
};

/**
 * Provides cross-platform keyboard shortcuts on Windows/Linux (where the native
 * top menu bar is hidden to keep the dark window chrome clean).
 */
export function useKeyboardShortcuts() {
  const { isMac } = usePlatform();
  const queryClient = useQueryClient();
  const setSection = useAppStore((s) => s.setSection);

  React.useEffect(() => {
    if (isMac) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      const isInput =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        Boolean(target?.isContentEditable);
      if (isInput) return;

      const key = event.key.toLowerCase();

      if (event.shiftKey && key === "s") {
        event.preventDefault();
        setSection("smart-scan");
        void queryClient.refetchQueries({ queryKey: ["smart-scan"] });
        return;
      }

      if (!event.shiftKey && key === "r") {
        event.preventDefault();
        void queryClient.invalidateQueries();
        return;
      }

      if (!event.shiftKey && DIGIT_TO_SECTION[key]) {
        event.preventDefault();
        setSection(DIGIT_TO_SECTION[key]);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMac, queryClient, setSection]);
}
