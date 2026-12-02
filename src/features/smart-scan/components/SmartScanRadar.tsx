import React from "react";
import { Button } from "@/components/ui/Button";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatform } from "@/context/PlatformContext";
import {
  useDiskStatsQuery,
  useMemoryStatsQuery,
} from "@/features/performance/api";
import { formatBytes } from "@/utils/formatters";
import { findPrimaryDisk } from "@/utils/path";
import {
  CheckCircle2,
  Loader2,
  RotateCw,
  Sparkles,
  Trash2,
  HardDrive,
  Terminal,
  Copy,
  Shield,
  ChevronRight,
  AlertTriangle,
} from "lucide-react";

interface SmartScanRadarProps {
  isScanning: boolean;
  onStartScan: () => void;
  onCleanAll: () => void;
  scanCompleted: boolean;
  selectedCount: number;
  totalFoundCount: number;
  formattedSize: { value: string; unit: string };
  isCleaning: boolean;
}

export const SmartScanRadar: React.FC<SmartScanRadarProps> = ({
  isScanning,
  onStartScan,
  onCleanAll,
  scanCompleted,
  selectedCount,
  totalFoundCount,
  formattedSize,
  isCleaning,
}) => {
  const { platform, isWindows } = usePlatform();
  const [stageIdx, setStageIdx] = React.useState(0);
  const setSection = useAppStore((s) => s.setSection);
  const { data: diskStats = [] } = useDiskStatsQuery();
  const { data: memStats } = useMemoryStatsQuery();

  const scanStages = React.useMemo(
    () =>
      isWindows
        ? [
            "Inspecting %TEMP%, browser caches, and shader stores…",
            "Scanning npm, pnpm, Cargo, NuGet, and IDE caches…",
            "Checking Windows Update & Error Reporting temp folders…",
            "Analyzing Windows crash dumps and Recycle Bin…",
            `Calculating recoverable space on ${platform.root_label}…`,
          ]
        : [
            "Inspecting ~/Library/Caches and WebKit stores…",
            "Searching Xcode DerivedData and iOS DeviceSupport…",
            "Scanning Node Modules, Cargo and package registries…",
            "Analyzing macOS system logs and crash reports…",
            `Calculating recoverable space on ${platform.root_label}…`,
          ],
    [isWindows, platform.root_label]
  );

  const primaryDisk = findPrimaryDisk(diskStats);
  const diskFree = primaryDisk
    ? formatBytes(primaryDisk.available_bytes)
    : "--";
  const diskTotal = primaryDisk ? formatBytes(primaryDisk.total_bytes) : "--";
  const diskUsedPct =
    primaryDisk && primaryDisk.total_bytes > 0
      ? (primaryDisk.used_bytes / primaryDisk.total_bytes) * 100
      : 0;
  const isDiskLow = diskUsedPct > 85;
  const memPct = memStats?.percentage_used ?? 0;

  React.useEffect(() => {
    if (!isScanning) return;
    const timer = setInterval(() => {
      setStageIdx((prev) => (prev + 1) % scanStages.length);
    }, 1200);
    return () => clearInterval(timer);
  }, [isScanning, scanStages.length]);

  const isIdle = !isScanning && !isCleaning && !scanCompleted;

  return (
    <div
      className={`w-full max-w-[780px] mx-auto flex flex-col items-center justify-center px-4 text-center select-none ${
        isIdle ? "min-h-[calc(100vh-120px)] py-6" : "py-5"
      }`}
    >
      {/* Hero Orb & Status Centerpiece */}
      <div className="relative h-44 w-44 rounded-full flex items-center justify-center mb-6">
        {/* Smooth radial-gradient aura (avoids WKWebView blur-3xl tile seam artifact) */}
        <div
          className={`absolute -inset-20 rounded-full transition-opacity duration-500 pointer-events-none ${
            isCleaning || isScanning || isIdle ? "animate-orb-breathe" : ""
          }`}
          style={{
            background: isCleaning
              ? "radial-gradient(circle, rgba(244, 63, 94, 0.28) 0%, rgba(244, 63, 94, 0.08) 45%, transparent 70%)"
              : isScanning
              ? "radial-gradient(circle, rgba(14, 165, 233, 0.36) 0%, rgba(56, 189, 248, 0.12) 45%, transparent 70%)"
              : scanCompleted
              ? "radial-gradient(circle, rgba(52, 211, 153, 0.28) 0%, rgba(16, 185, 129, 0.08) 45%, transparent 70%)"
              : "radial-gradient(circle, rgba(37, 99, 235, 0.3) 0%, rgba(14, 165, 233, 0.12) 42%, transparent 70%)",
          }}
        />

        {/* Subtle outer orbital ring */}
        <div className="absolute -inset-2 rounded-full border border-sky-200/[0.07] pointer-events-none" />

        {/* Frosted glass disc */}
        <div className="absolute inset-0 rounded-full border border-sky-200/[0.15] bg-gradient-to-b from-sky-200/[0.09] via-sky-200/[0.03] to-[#060913]/50 shadow-[inset_0_1px_1px_rgba(219,234,254,0.2),0_18px_44px_rgba(2,6,18,0.6)] backdrop-blur-md" />

        {/* Inner recessed well */}
        <div className="absolute inset-3.5 rounded-full border border-sky-200/[0.08] bg-gradient-to-b from-[#0f172a] to-[#080d18] shadow-[inset_0_4px_16px_rgba(0,0,0,0.7)]" />

        {/* Animated sweep arc when scanning */}
        {isScanning && (
          <div className="absolute inset-0 rounded-full animate-radar-sweep pointer-events-none">
            <div
              className="h-full w-full rounded-full"
              style={{
                background:
                  "conic-gradient(from 0deg, transparent 0deg, transparent 250deg, rgba(56, 189, 248, 0.75) 360deg)",
                WebkitMaskImage:
                  "radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px))",
                maskImage:
                  "radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px))",
              }}
            />
          </div>
        )}

        {/* Center Content */}
        <div className="relative z-10 flex flex-col items-center justify-center px-4">
          {isCleaning ? (
            <>
              <Loader2 className="h-8 w-8 text-[#38bdf8] animate-mac-spin mb-1.5" />
              <span className="text-[12px] font-semibold text-white/90">
                Cleaning…
              </span>
            </>
          ) : isScanning ? (
            <>
              <Loader2 className="h-8 w-8 text-[#38bdf8] animate-mac-spin mb-1.5" />
              <span className="text-[12px] font-semibold text-white/90">
                Scanning…
              </span>
            </>
          ) : scanCompleted ? (
            <>
              <CheckCircle2 className="h-5 w-5 text-[#30d158] mb-1" />
              <div className="flex items-baseline gap-1 tabular-nums">
                <span className="text-[32px] font-semibold text-white tracking-tight leading-none">
                  {formattedSize.value}
                </span>
                <span className="text-[14px] font-medium text-white/60">
                  {formattedSize.unit}
                </span>
              </div>
              <span className="text-[11px] text-white/45 mt-1 tabular-nums">
                {selectedCount} of {totalFoundCount} selected
              </span>
            </>
          ) : (
            <div className="h-[78px] w-[78px] rounded-[20px] border border-white/[0.16] shadow-[0_10px_28px_rgba(10,132,255,0.28)] overflow-hidden">
              <img
                src="/icon.png"
                alt="Sikat Smart Care"
                className="w-full h-full object-cover"
              />
            </div>
          )}
        </div>
      </div>

      {/* Headline & Description */}
      <h2 className="text-[24px] font-semibold text-white tracking-[-0.025em] mb-1.5 leading-tight">
        {isCleaning
          ? `Cleaning Your ${platform.device_noun}…`
          : isScanning
          ? "Analyzing System Volumes…"
          : scanCompleted
          ? "Cleanup Ready"
          : `Keep Your ${platform.device_noun} Fast & Clean`}
      </h2>

      <p className="text-[13px] text-white/50 max-w-[460px] mb-6 leading-relaxed">
        {isCleaning
          ? "Permanently deleting selected caches, build artifacts, and temporary logs."
          : isScanning
          ? scanStages[stageIdx]
          : scanCompleted
          ? "Review detected items below. Only safe temporary caches and build artifacts are selected."
          : isWindows
          ? "One-click scan for hidden app caches, Windows temp files, package manager stores, and crash logs—with zero risk to personal files."
          : "One-click scan for hidden app caches, Xcode DerivedData, package artifacts, and system logs—with zero risk to personal files."}
      </p>

      {/* Indeterminate progress bar while scanning */}
      {isScanning && (
        <div className="w-full max-w-[280px] mb-5">
          <ProgressBar indeterminate color="gradient" size="xs" />
        </div>
      )}

      {/* Primary Action CTA */}
      <div className="flex items-center gap-3">
        {isScanning ? (
          <Button variant="secondary" size="lg" disabled className="rounded-full px-6">
            <Loader2 className="h-3.5 w-3.5 animate-mac-spin" />
            Scanning Volumes…
          </Button>
        ) : scanCompleted ? (
          <>
            <Button
              variant="gradient"
              size="xl"
              onClick={onCleanAll}
              disabled={selectedCount === 0 || isCleaning}
              isLoading={isCleaning}
              className="px-7"
            >
              <Trash2 className="h-4 w-4" />
              Clean Now ({formattedSize.value} {formattedSize.unit})
            </Button>
            <Button
              variant="secondary"
              size="lg"
              onClick={onStartScan}
              disabled={isCleaning}
              className="rounded-full px-5 h-11"
            >
              <RotateCw className="h-3.5 w-3.5" />
              Rescan
            </Button>
          </>
        ) : (
          <Button
            variant="gradient"
            size="xl"
            onClick={onStartScan}
            isLoading={isScanning}
            className="px-8"
          >
            <Sparkles className="h-4 w-4" />
            Scan My {platform.device_noun}
          </Button>
        )}
      </div>

      {/* Live System Health & Quick Access Bento Grid (shown on idle home screen) */}
      {isIdle && (
        <div className="w-full mt-9 pt-7 border-t border-white/[0.06] space-y-3 text-left">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/35">
              {platform.device_noun} Health &amp; Quick Tools
            </span>
            <span className="text-[11.5px] text-white/40 tabular-nums">
              RAM {memPct.toFixed(0)}% · {diskFree} available of {diskTotal}
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Tile 1: Storage Health (Live) */}
            <button
              type="button"
              onClick={() => setSection("space-lens")}
              className="group mac-card p-3.5 text-left hover:border-white/[0.16] hover:bg-white/[0.05] transition-all cursor-pointer flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between">
                <span
                  className={`h-7 w-7 rounded-[8px] border flex items-center justify-center ${
                    isDiskLow
                      ? "bg-[#ff453a]/15 border-[#ff453a]/25 text-[#ff6961]"
                      : "bg-[#30d158]/15 border-[#30d158]/25 text-[#4cd964]"
                  }`}
                >
                  {isDiskLow ? (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  ) : (
                    <HardDrive className="h-3.5 w-3.5" />
                  )}
                </span>
                <span
                  className={`text-[10.5px] font-semibold px-1.5 py-0.5 rounded-full ${
                    isDiskLow
                      ? "bg-[#ff453a]/15 text-[#ff6961]"
                      : "bg-[#30d158]/15 text-[#4cd964]"
                  }`}
                >
                  {isDiskLow ? "Low Space" : "Healthy"}
                </span>
              </div>
              <div>
                <div className="text-[14px] font-semibold text-white/95 tabular-nums leading-tight">
                  {diskFree} free
                </div>
                <div className="text-[11.5px] text-white/45 mt-0.5 flex items-center justify-between">
                  <span>Inspect Space Lens</span>
                  <ChevronRight className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              </div>
            </button>

            {/* Tile 2: System Junk */}
            <button
              type="button"
              onClick={() => setSection("system-junk")}
              className="group mac-card p-3.5 text-left hover:border-white/[0.16] hover:bg-white/[0.05] transition-all cursor-pointer flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between">
                <span className="h-7 w-7 rounded-[8px] bg-[#5ac8fa]/15 border border-[#5ac8fa]/25 text-[#5ac8fa] flex items-center justify-center">
                  <HardDrive className="h-3.5 w-3.5" />
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-white/25 group-hover:text-white/70 transition-colors" />
              </div>
              <div>
                <div className="text-[13px] font-semibold text-white/92 leading-tight">
                  System Junk
                </div>
                <div className="text-[11.5px] text-white/45 mt-0.5">
                  App caches, logs &amp; {platform.trash_name}
                </div>
              </div>
            </button>

            {/* Tile 3: Dev Artifacts */}
            <button
              type="button"
              onClick={() => setSection("developer-junk")}
              className="group mac-card p-3.5 text-left hover:border-white/[0.16] hover:bg-white/[0.05] transition-all cursor-pointer flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between">
                <span className="h-7 w-7 rounded-[8px] bg-[#bf5af2]/15 border border-[#bf5af2]/25 text-[#c77dff] flex items-center justify-center">
                  <Terminal className="h-3.5 w-3.5" />
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-white/25 group-hover:text-white/70 transition-colors" />
              </div>
              <div>
                <div className="text-[13px] font-semibold text-white/92 leading-tight">
                  Dev Artifacts
                </div>
                <div className="text-[11.5px] text-white/45 mt-0.5">
                  {isWindows ? "Cargo, npm, NuGet & IDEs" : "Xcode, Cargo, npm & IDEs"}
                </div>
              </div>
            </button>

            {/* Tile 4: Duplicates & Privacy */}
            <button
              type="button"
              onClick={() => setSection("duplicates")}
              className="group mac-card p-3.5 text-left hover:border-white/[0.16] hover:bg-white/[0.05] transition-all cursor-pointer flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="h-7 w-7 rounded-[8px] bg-[#ff9f0a]/15 border border-[#ff9f0a]/25 text-[#ffb340] flex items-center justify-center">
                    <Copy className="h-3.5 w-3.5" />
                  </span>
                  <span className="h-7 w-7 rounded-[8px] bg-[#30d158]/15 border border-[#30d158]/25 text-[#4cd964] flex items-center justify-center">
                    <Shield className="h-3.5 w-3.5" />
                  </span>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-white/25 group-hover:text-white/70 transition-colors" />
              </div>
              <div>
                <div className="text-[13px] font-semibold text-white/92 leading-tight">
                  Duplicates
                </div>
                <div className="text-[11.5px] text-white/45 mt-0.5">
                  SHA-256 exact file finder
                </div>
              </div>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
