import React, { Suspense, lazy } from "react";
import { motion, AnimatePresence } from "motion/react";
import { startWindowDragging } from "@/services/tauri";
import { Sidebar } from "./Sidebar";
import { getSectionMeta } from "./navigation";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatform } from "@/context/PlatformContext";
import { useNativeMenuEvents, useKeyboardShortcuts } from "@/hooks";
import { UpdaterModal } from "@/components/ui/UpdaterModal";
import { Toaster } from "@/components/ui/Toaster";
import {
  useMemoryStatsQuery,
  useDiskStatsQuery,
} from "@/features/performance/api";
import { formatBytes } from "@/utils/formatters";
import { findPrimaryDisk } from "@/utils/path";
import { SmartScanView, CleanSuccessModal } from "@/features/smart-scan";
import { Cpu, HardDrive, Layers } from "lucide-react";

const SystemJunkView = lazy(() =>
  import("@/features/system-junk").then((m) => ({ default: m.SystemJunkView }))
);
const DeveloperJunkView = lazy(() =>
  import("@/features/developer-junk").then((m) => ({
    default: m.DeveloperJunkView,
  }))
);
const DuplicatesView = lazy(() =>
  import("@/features/duplicates").then((m) => ({ default: m.DuplicatesView }))
);
const PrivacyView = lazy(() =>
  import("@/features/privacy").then((m) => ({ default: m.PrivacyView }))
);
const SpaceLensView = lazy(() =>
  import("@/features/space-lens").then((m) => ({ default: m.SpaceLensView }))
);
const LargeFilesView = lazy(() =>
  import("@/features/large-files").then((m) => ({ default: m.LargeFilesView }))
);
const AppManagerView = lazy(() =>
  import("@/features/app-manager").then((m) => ({ default: m.AppManagerView }))
);
const StartupItemsView = lazy(() =>
  import("@/features/startup-items").then((m) => ({
    default: m.StartupItemsView,
  }))
);
const PerformanceView = lazy(() =>
  import("@/features/performance").then((m) => ({ default: m.PerformanceView }))
);
const OptimizeRepairView = lazy(() =>
  import("@/features/optimize-repair").then((m) => ({
    default: m.OptimizeRepairView,
  }))
);

const FooterTelemetry: React.FC = React.memo(() => {
  const { platform } = usePlatform();
  const { data: memStats } = useMemoryStatsQuery();
  const { data: diskStats = [] } = useDiskStatsQuery();

  const primaryDisk = findPrimaryDisk(diskStats);
  const memUsedPercent = memStats?.percentage_used ?? 0;
  const cpuUsage = memStats?.cpu_usage ?? 0;
  const diskFree = primaryDisk
    ? formatBytes(primaryDisk.available_bytes)
    : "--";

  return (
    <footer className="h-[26px] w-full flex-shrink-0 border-t border-sky-200/[0.07] bg-[#080c14]/90 backdrop-blur-md px-5 flex items-center justify-between text-[11px] text-slate-400 select-none tabular-nums relative z-10">
      <div className="flex items-center gap-4">
        <span className="inline-flex items-center gap-1.5">
          <HardDrive className="h-3 w-3 text-slate-500" />
          <span>{primaryDisk?.name ?? platform.root_label}:</span>
          <span className="text-slate-200 font-medium">{diskFree} free</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Layers className="h-3 w-3 text-slate-500" />
          <span>RAM</span>
          <span className="text-slate-200 font-medium">
            {memUsedPercent.toFixed(0)}%
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Cpu className="h-3 w-3 text-slate-500" />
          <span>CPU</span>
          <span className="text-slate-200 font-medium">
            {cpuUsage.toFixed(1)}%
          </span>
        </span>
      </div>

      <span className="inline-flex items-center gap-1.5 text-slate-500">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400/80" />
        <span>Ready · {platform.os_label}</span>
      </span>
    </footer>
  );
});

const ViewFallback: React.FC = () => (
  <div className="h-full w-full flex items-center justify-center">
    <div className="h-5 w-5 rounded-full border-2 border-sky-400/30 border-t-sky-400 animate-spin" />
  </div>
);

export const AppLayout: React.FC = () => {
  useNativeMenuEvents();
  useKeyboardShortcuts();

  const { platform } = usePlatform();
  const {
    currentSection,
    showSuccessModal,
    setShowSuccessModal,
    showUpdaterModal,
    setShowUpdaterModal,
    lastReclaimedBytes,
  } = useAppStore();

  const meta = getSectionMeta(currentSection, platform);
  const hasOverlayTitlebar = platform.capabilities.window_overlay_titlebar;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0d1320] text-[#f1f5f9]">
      <Sidebar />

      <main className="flex-1 min-w-0 h-full flex flex-col relative overflow-hidden bg-[#0d1320]">
        <div
          className="absolute inset-0 pointer-events-none transition-all duration-500"
          style={{ background: meta.aura }}
        />

        {/* Header Strip (acts as drag region when macOS overlay titlebar is active) */}
        <header
          className="h-11 w-full flex-shrink-0 px-6 flex items-center justify-between cursor-default select-none relative z-10 border-b border-sky-200/[0.07]"
          data-tauri-drag-region={hasOverlayTitlebar ? true : undefined}
          onMouseDown={hasOverlayTitlebar ? startWindowDragging : undefined}
        >
          <div
            className="flex items-center gap-2 min-w-0 pointer-events-none"
            data-tauri-drag-region={hasOverlayTitlebar ? true : undefined}
          >
            <span className="text-[13px] font-semibold text-slate-100 tracking-[-0.01em] truncate">
              {meta.title}
            </span>
            <span className="text-slate-600 text-xs">/</span>
            <span className="text-[12px] text-slate-400 truncate">
              {meta.subtitle}
            </span>
          </div>
        </header>

        <div className="flex-1 overflow-hidden relative z-10">
          <Suspense fallback={<ViewFallback />}>
            <AnimatePresence mode="wait">
              <motion.div
                key={currentSection}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -2 }}
                transition={{ duration: 0.14, ease: "easeOut" }}
                className="h-full w-full overflow-hidden"
              >
                {currentSection === "smart-scan" && <SmartScanView />}
                {currentSection === "system-junk" && <SystemJunkView />}
                {currentSection === "developer-junk" && <DeveloperJunkView />}
                {currentSection === "duplicates" && <DuplicatesView />}
                {currentSection === "privacy" && <PrivacyView />}
                {currentSection === "space-lens" && <SpaceLensView />}
                {currentSection === "large-files" && <LargeFilesView />}
                {currentSection === "app-manager" && <AppManagerView />}
                {currentSection === "startup-items" && <StartupItemsView />}
                {currentSection === "optimize-repair" && <OptimizeRepairView />}
                {currentSection === "performance" && <PerformanceView />}
              </motion.div>
            </AnimatePresence>
          </Suspense>
        </div>

        <FooterTelemetry />
      </main>

      <CleanSuccessModal
        isOpen={showSuccessModal}
        onClose={() => setShowSuccessModal(false)}
        reclaimedBytes={lastReclaimedBytes}
      />

      <UpdaterModal
        isOpen={showUpdaterModal}
        onClose={() => setShowUpdaterModal(false)}
      />

      <Toaster />
    </div>
  );
};
