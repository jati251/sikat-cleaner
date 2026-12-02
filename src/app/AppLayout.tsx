import React, { Suspense, lazy } from "react";
import { motion, AnimatePresence } from "motion/react";
import { startWindowDragging } from "@/services/tauriClient";
import { Sidebar } from "./Sidebar";
import { useAppStore } from "@/stores/useAppStore";
import { useNativeMenuEvents } from "@/hooks/useNativeMenuEvents";
import { UpdaterModal } from "@/components/ui/UpdaterModal";
import { Toaster } from "@/components/ui/Toaster";
import {
  useMemoryStatsQuery,
  useDiskStatsQuery,
} from "@/features/performance/api";
import { formatBytes } from "@/utils/formatters";
import { NavSection } from "@/types";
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

const SECTION_META: Record<
  NavSection,
  { title: string; subtitle: string; aura: string }
> = {
  "smart-scan": {
    title: "Smart Care",
    subtitle: "Diagnostics & one-click cleanup",
    aura: "radial-gradient(65% 50% at 50% 0%, rgba(37, 99, 235, 0.2) 0%, rgba(14, 165, 233, 0.08) 45%, transparent 100%)",
  },
  "system-junk": {
    title: "System Junk",
    subtitle: "Application caches, logs & Trash",
    aura: "radial-gradient(60% 45% at 50% 0%, rgba(14, 165, 233, 0.16) 0%, transparent 100%)",
  },
  "developer-junk": {
    title: "Dev Artifacts",
    subtitle: "Xcode, package managers, IDEs & build outputs",
    aura: "radial-gradient(60% 45% at 50% 0%, rgba(139, 92, 246, 0.16) 0%, transparent 100%)",
  },
  duplicates: {
    title: "Duplicates",
    subtitle: "SHA-256 verified duplicate file finder",
    aura: "radial-gradient(60% 45% at 50% 0%, rgba(245, 158, 11, 0.13) 0%, transparent 100%)",
  },
  privacy: {
    title: "Privacy",
    subtitle: "Browser history, cookies & macOS recent traces",
    aura: "radial-gradient(60% 45% at 50% 0%, rgba(16, 185, 129, 0.14) 0%, transparent 100%)",
  },
  "space-lens": {
    title: "Space Lens",
    subtitle: "Interactive storage map & directory drill-down",
    aura: "radial-gradient(60% 45% at 50% 0%, rgba(20, 184, 166, 0.15) 0%, transparent 100%)",
  },
  "large-files": {
    title: "Large & Old Files",
    subtitle: "Oversized files, installer sweeper & storage breakdown",
    aura: "radial-gradient(60% 45% at 50% 0%, rgba(245, 158, 11, 0.15) 0%, transparent 100%)",
  },
  "app-manager": {
    title: "Uninstaller",
    subtitle: "Complete app removal & leftovers",
    aura: "radial-gradient(60% 45% at 50% 0%, rgba(249, 115, 22, 0.13) 0%, transparent 100%)",
  },
  "startup-items": {
    title: "Startup Items",
    subtitle: "LaunchAgents & LaunchDaemons",
    aura: "radial-gradient(60% 45% at 50% 0%, rgba(56, 189, 248, 0.15) 0%, transparent 100%)",
  },
  "optimize-repair": {
    title: "Optimize & Repair",
    subtitle: "Bottleneck audit, Lightweight Mode, macOS repairs & System Data X-Ray",
    aura: "radial-gradient(60% 45% at 50% 0%, rgba(56, 189, 248, 0.16) 0%, rgba(52, 211, 153, 0.08) 55%, transparent 100%)",
  },
  performance: {
    title: "System Monitor",
    subtitle: "Live CPU, RAM, app footprints, network & maintenance",
    aura: "radial-gradient(60% 45% at 50% 0%, rgba(52, 211, 153, 0.14) 0%, transparent 100%)",
  },
};

/**
 * Isolated telemetry footer so 3s RAM/CPU polling does not re-render
 * the entire AppLayout tree or active feature views.
 */
const FooterTelemetry: React.FC = React.memo(() => {
  const { data: memStats } = useMemoryStatsQuery();
  const { data: diskStats = [] } = useDiskStatsQuery();

  const primaryDisk =
    diskStats.find((d) => d.mount_point === "/") ?? diskStats[0];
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
          <span>{primaryDisk?.name ?? "Macintosh HD"}:</span>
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
        <span>Ready</span>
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

  const {
    currentSection,
    showSuccessModal,
    setShowSuccessModal,
    showUpdaterModal,
    setShowUpdaterModal,
    lastReclaimedBytes,
  } = useAppStore();

  const meta = SECTION_META[currentSection];

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0d1320] text-[#f1f5f9]">
      {/* Midnight Source List Sidebar */}
      <Sidebar />

      {/* Main Window Content */}
      <main className="flex-1 min-w-0 h-full flex flex-col relative overflow-hidden bg-[#0d1320]">
        {/* Atmospheric section-aware ambient glow */}
        <div
          className="absolute inset-0 pointer-events-none transition-all duration-500"
          style={{ background: meta.aura }}
        />

        {/* Seamless macOS Titlebar / Drag Strip */}
        <header
          className="h-11 w-full flex-shrink-0 px-6 flex items-center justify-between cursor-default select-none relative z-10 border-b border-sky-200/[0.07]"
          data-tauri-drag-region
          onMouseDown={startWindowDragging}
        >
          <div
            className="flex items-center gap-2 min-w-0 pointer-events-none"
            data-tauri-drag-region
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

        {/* Active View Canvas */}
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

        {/* Ultra-minimal Midnight Footer Telemetry Strip */}
        <FooterTelemetry />
      </main>

      {/* Reclaim Celebration Modal */}
      <CleanSuccessModal
        isOpen={showSuccessModal}
        onClose={() => setShowSuccessModal(false)}
        reclaimedBytes={lastReclaimedBytes}
      />

      {/* Software Updater Sheet */}
      <UpdaterModal
        isOpen={showUpdaterModal}
        onClose={() => setShowUpdaterModal(false)}
      />

      {/* Lightweight macOS Toast Notifications */}
      <Toaster />
    </div>
  );
};
