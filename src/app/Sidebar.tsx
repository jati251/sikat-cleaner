import React from "react";
import { startWindowDragging } from "@/services/tauriClient";
import { APP_VERSION } from "@/config/app";
import { useAppStore } from "@/stores/useAppStore";
import {
  useMemoryStatsQuery,
  useDiskStatsQuery,
} from "@/features/performance/api";
import { NavSection } from "@/types";
import { formatBytes } from "@/utils/formatters";
import {
  Sparkles,
  HardDrive,
  Terminal,
  Copy,
  Shield,
  PieChart,
  FileStack,
  Package,
  Rocket,
  Activity,
  Wrench,
  ArrowUpCircle,
} from "lucide-react";

interface NavItem {
  id: NavSection;
  label: string;
  icon: React.ElementType;
  iconColor: string;
  iconBg: string;
}

const NAV_GROUPS: { groupName: string; items: NavItem[] }[] = [
  {
    groupName: "Overview",
    items: [
      {
        id: "smart-scan",
        label: "Smart Care",
        icon: Sparkles,
        iconColor: "text-sky-300",
        iconBg: "bg-sky-400/15 border-sky-300/25",
      },
    ],
  },
  {
    groupName: "Cleanup",
    items: [
      {
        id: "system-junk",
        label: "System Junk",
        icon: HardDrive,
        iconColor: "text-cyan-300",
        iconBg: "bg-cyan-400/15 border-cyan-300/25",
      },
      {
        id: "developer-junk",
        label: "Dev Artifacts",
        icon: Terminal,
        iconColor: "text-violet-300",
        iconBg: "bg-violet-400/15 border-violet-300/25",
      },
      {
        id: "duplicates",
        label: "Duplicates",
        icon: Copy,
        iconColor: "text-amber-300",
        iconBg: "bg-amber-400/15 border-amber-300/25",
      },
      {
        id: "privacy",
        label: "Privacy",
        icon: Shield,
        iconColor: "text-emerald-300",
        iconBg: "bg-emerald-400/15 border-emerald-300/25",
      },
      {
        id: "space-lens",
        label: "Space Lens",
        icon: PieChart,
        iconColor: "text-teal-300",
        iconBg: "bg-teal-400/15 border-teal-300/25",
      },
      {
        id: "large-files",
        label: "Large & Old Files",
        icon: FileStack,
        iconColor: "text-amber-300",
        iconBg: "bg-amber-400/15 border-amber-300/25",
      },
    ],
  },
  {
    groupName: "Applications",
    items: [
      {
        id: "app-manager",
        label: "Uninstaller",
        icon: Package,
        iconColor: "text-orange-300",
        iconBg: "bg-orange-400/15 border-orange-300/25",
      },
      {
        id: "startup-items",
        label: "Startup Items",
        icon: Rocket,
        iconColor: "text-sky-300",
        iconBg: "bg-sky-400/15 border-sky-300/25",
      },
    ],
  },
  {
    groupName: "System",
    items: [
      {
        id: "optimize-repair",
        label: "Optimize & Repair",
        icon: Wrench,
        iconColor: "text-sky-300",
        iconBg: "bg-sky-400/15 border-sky-300/25",
      },
      {
        id: "performance",
        label: "System Monitor",
        icon: Activity,
        iconColor: "text-emerald-300",
        iconBg: "bg-emerald-400/15 border-emerald-300/25",
      },
    ],
  },
];

export const Sidebar: React.FC = () => {
  const { currentSection, setSection, setShowUpdaterModal } = useAppStore();
  const { data: memStats } = useMemoryStatsQuery();
  const { data: diskStats = [] } = useDiskStatsQuery();

  const primaryDisk =
    diskStats.find((d) => d.mount_point === "/") ?? diskStats[0];
  const memUsedPercent = memStats?.percentage_used ?? 0;
  const diskFree = primaryDisk
    ? formatBytes(primaryDisk.available_bytes)
    : "--";
  const diskUsedPercent =
    primaryDisk && primaryDisk.total_bytes > 0
      ? (primaryDisk.used_bytes / primaryDisk.total_bytes) * 100
      : 0;

  const isDiskLow = diskUsedPercent > 85;
  const isMemHigh = memUsedPercent > 85;

  return (
    <aside className="w-[232px] h-full bg-[#090d16] border-r border-sky-200/[0.08] flex flex-col justify-between select-none flex-shrink-0 relative">
      {/* Dedicated macOS Traffic Lights Safe Zone + Brand Identity */}
      <div
        className="pt-11 pb-3.5 px-4 cursor-default flex-shrink-0"
        data-tauri-drag-region
        onMouseDown={startWindowDragging}
      >
        <div
          className="flex items-center gap-2.5 pointer-events-none"
          data-tauri-drag-region
        >
          <div className="h-8 w-8 rounded-[8px] border border-sky-200/[0.18] shadow-[0_2px_12px_rgba(14,165,233,0.28)] flex-shrink-0 overflow-hidden">
            <img
              src="/icon.png"
              alt="Sikat Cleaner"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <div className="text-[13.5px] font-semibold text-slate-100 tracking-[-0.015em] leading-tight truncate">
              Sikat Cleaner
            </div>
            <div className="text-[11px] text-slate-400/80 leading-tight mt-0.5">
              v{APP_VERSION} · macOS
            </div>
          </div>
        </div>
      </div>

      {/* macOS Source List Navigation */}
      <div className="px-2.5 flex-1 min-h-0 overflow-hidden">
        <nav className="space-y-4 overflow-y-auto h-full py-1 mac-scroll">
          {NAV_GROUPS.map((group) => (
            <div key={group.groupName} className="space-y-0.5">
              <span className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-500 block">
                {group.groupName}
              </span>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = currentSection === item.id;
                  const Icon = item.icon;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSection(item.id)}
                      className={`group w-full flex items-center gap-2.5 px-2 py-[6px] rounded-[8px] transition-all duration-150 cursor-pointer text-left text-[13px] relative ${
                        isActive
                          ? "bg-sky-400/[0.12] text-sky-50 font-medium border border-sky-300/[0.2] shadow-[inset_0_1px_0_rgba(186,230,253,0.14),0_2px_10px_rgba(2,6,23,0.35)]"
                          : "text-slate-400 border border-transparent hover:bg-sky-200/[0.05] hover:text-slate-100 font-normal"
                      }`}
                    >
                      {isActive && (
                        <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r-full bg-sky-400" />
                      )}
                      <span
                        className={`h-[22px] w-[22px] rounded-[6px] border flex items-center justify-center flex-shrink-0 transition-all ${
                          isActive
                            ? `${item.iconBg} ${item.iconColor}`
                            : "bg-sky-200/[0.04] border-sky-200/[0.06] text-slate-400 group-hover:text-slate-200"
                        }`}
                      >
                        <Icon className="h-[13px] w-[13px]" />
                      </span>
                      <span className="truncate leading-none">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* Bottom Compact System Health & Updates */}
      <div className="p-3 flex-shrink-0">
        <div className="rounded-[11px] bg-sky-200/[0.035] border border-sky-200/[0.08] p-3 space-y-2.5 shadow-[inset_0_1px_0_rgba(186,230,253,0.06)]">
          {/* Memory Mini Gauge */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] tabular-nums">
              <span className="text-slate-400 font-medium">Memory</span>
              <span
                className={`font-medium ${
                  isMemHigh
                    ? "text-rose-400"
                    : memUsedPercent > 70
                    ? "text-amber-300"
                    : "text-sky-300"
                }`}
              >
                {memUsedPercent.toFixed(0)}%
              </span>
            </div>
            <div className="h-[4px] w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isMemHigh
                    ? "bg-rose-500"
                    : memUsedPercent > 70
                    ? "bg-amber-400"
                    : "bg-sky-400"
                }`}
                style={{
                  width: `${Math.min(100, Math.max(0, memUsedPercent))}%`,
                }}
              />
            </div>
          </div>

          {/* Storage Mini Gauge */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] tabular-nums">
              <span className="text-slate-400 font-medium">Storage</span>
              <span
                className={`font-medium ${
                  isDiskLow ? "text-rose-400" : "text-emerald-400"
                }`}
              >
                {diskFree} free
              </span>
            </div>
            <div className="h-[4px] w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isDiskLow ? "bg-rose-500" : "bg-emerald-400"
                }`}
                style={{
                  width: `${Math.min(100, Math.max(0, diskUsedPercent))}%`,
                }}
              />
            </div>
          </div>

          {/* Check for Updates */}
          <button
            type="button"
            onClick={() => setShowUpdaterModal(true)}
            className="w-full pt-2 border-t border-sky-200/[0.08] flex items-center justify-between text-[11px] text-slate-400 hover:text-sky-300 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <ArrowUpCircle className="h-3.5 w-3.5 text-sky-400" />
              <span>Check for Updates</span>
            </span>
            <span className="text-slate-500 tabular-nums">v{APP_VERSION}</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
