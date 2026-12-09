import React from "react";
import { useQuery } from "@tanstack/react-query";
import { safeInvoke } from "@/services/tauri";
import { detectBrowserFallbackPlatform } from "@/services/platform";
import type { PlatformInfo } from "@/types";

export interface PlatformContextValue {
  platform: PlatformInfo;
  isMac: boolean;
  isWindows: boolean;
  revealLabel: string;
}

const FALLBACK_PLATFORM = detectBrowserFallbackPlatform();

const PlatformContext = React.createContext<PlatformContextValue>({
  platform: FALLBACK_PLATFORM,
  isMac: FALLBACK_PLATFORM.os === "macos",
  isWindows: FALLBACK_PLATFORM.os === "windows",
  revealLabel: `Reveal in ${FALLBACK_PLATFORM.file_manager_name}`,
});

export const PlatformProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { data } = useQuery({
    queryKey: ["platform-info"],
    queryFn: () => safeInvoke<PlatformInfo>("get_platform_info"),
    staleTime: Infinity,
    gcTime: Infinity,
    placeholderData: FALLBACK_PLATFORM,
  });

  const platform = data ?? FALLBACK_PLATFORM;

  const value = React.useMemo<PlatformContextValue>(
    () => ({
      platform,
      isMac: platform.os === "macos",
      isWindows: platform.os === "windows",
      revealLabel: `Reveal in ${platform.file_manager_name}`,
    }),
    [platform]
  );

  return (
    <PlatformContext.Provider value={value}>
      {children}
    </PlatformContext.Provider>
  );
};

export function usePlatform(): PlatformContextValue {
  return React.useContext(PlatformContext);
}
