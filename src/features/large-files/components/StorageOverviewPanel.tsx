import React from "react";
import { useStorageOverviewQuery } from "../api";
import { useAppStore } from "@/stores/useAppStore";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { LoadingState } from "@/components/ui/LoadingState";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { formatBytes } from "@/utils/formatters";
import { revealInFileManager } from "@/services/tauri";
import { usePlatform } from "@/context/PlatformContext";
import {
  HardDrive,
  FolderOpen,
  PieChart,
  RefreshCw,
  Code2,
  Package,
  Download,
  Film,
  Folder,
  Layers,
} from "lucide-react";

const CATEGORY_META: Record<
  string,
  {
    label: string;
    barClass: string;
    progressColor: "purple" | "cyan" | "emerald" | "amber" | "rose";
    badgeVariant: "purple" | "cyan" | "emerald" | "amber" | "rose" | "neutral";
    icon: React.ElementType;
  }
> = {
  projects: {
    label: "Projects",
    barClass: "bg-[#bf5af2]",
    progressColor: "purple",
    badgeVariant: "purple",
    icon: Code2,
  },
  library: {
    label: "Library",
    barClass: "bg-[#0a84ff]",
    progressColor: "cyan",
    badgeVariant: "cyan",
    icon: Layers,
  },
  apps: {
    label: "Apps",
    barClass: "bg-[#ff9f0a]",
    progressColor: "amber",
    badgeVariant: "amber",
    icon: Package,
  },
  dev_hidden: {
    label: "Dev / AI Dotdirs",
    barClass: "bg-[#ff453a]",
    progressColor: "rose",
    badgeVariant: "rose",
    icon: Code2,
  },
  downloads: {
    label: "Downloads",
    barClass: "bg-[#30d158]",
    progressColor: "emerald",
    badgeVariant: "emerald",
    icon: Download,
  },
  media: {
    label: "Media",
    barClass: "bg-[#64d2ff]",
    progressColor: "cyan",
    badgeVariant: "cyan",
    icon: Film,
  },
  other: {
    label: "Other",
    barClass: "bg-slate-400",
    progressColor: "cyan",
    badgeVariant: "neutral",
    icon: Folder,
  },
};

export const StorageOverviewPanel: React.FC = () => {
  const { platform, isWindows, revealLabel } = usePlatform();
  const openSpaceLensAt = useAppStore((s) => s.openSpaceLensAt);
  const {
    data: overview,
    isLoading,
    isRefetching,
    refetch,
  } = useStorageOverviewQuery(true);

  const getCategoryMeta = (cat: string) => {
    const base = CATEGORY_META[cat] ?? CATEGORY_META.other;
    if (cat === "library" && isWindows) {
      return { ...base, label: "AppData" };
    }
    return base;
  };

  if (isLoading) {
    return (
      <LoadingState
        title="Mapping Top Storage Consumers"
        label={`Calculating real folder sizes across ${platform.apps_dir_path} and your Home directory (including hidden dev folders)…`}
      />
    );
  }

  if (!overview) {
    return <ErrorBanner message="Failed to scan storage overview." />;
  }

  const usedPct =
    overview.disk_total_bytes > 0
      ? (overview.disk_used_bytes / overview.disk_total_bytes) * 100
      : 0;
  const maxBucketBytes = overview.buckets[0]?.size_bytes || 1;
  const categoryTotals = overview.buckets.reduce<Record<string, number>>(
    (acc, b) => {
      acc[b.category] = (acc[b.category] ?? 0) + b.size_bytes;
      return acc;
    },
    {}
  );
  const totalCategorized = Math.max(overview.total_scanned_bytes, 1);

  return (
    <div className="space-y-4 pb-4">
      {/* Disk Summary + Stacked Visual Bar */}
      <div className="mac-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-[10px] bg-[#ff9f0a]/12 border border-[#ff9f0a]/20 text-[#ff9f0a] flex items-center justify-center flex-shrink-0">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-[14px] font-semibold text-white/95 tabular-nums">
                  {formatBytes(overview.disk_available_bytes)} Free of{" "}
                  {formatBytes(overview.disk_total_bytes)}
                </h3>
                <Badge variant={usedPct > 85 ? "rose" : usedPct > 70 ? "amber" : "emerald"}>
                  {usedPct.toFixed(0)}% Used
                </Badge>
              </div>
              <p className="text-[12px] text-white/50">
                Heaviest top-level folders across {platform.apps_dir_path} and your Home directory (including dotfolders).
              </p>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => refetch()}
            isLoading={isRefetching}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Rescan
          </Button>
        </div>

        {/* Stacked Category Allocation Bar */}
        <div className="h-3 w-full rounded-full bg-black/35 overflow-hidden flex border border-white/[0.07]">
          {Object.entries(categoryTotals)
            .sort((a, b) => b[1] - a[1])
            .map(([cat, bytes]) => {
              const widthPct = Math.max(1.5, (bytes / totalCategorized) * 100);
              const meta = getCategoryMeta(cat);
              return (
                <div
                  key={cat}
                  title={`${meta.label}: ${formatBytes(bytes)}`}
                  className={`${meta.barClass} h-full border-r border-black/30 last:border-r-0`}
                  style={{ width: `${widthPct}%` }}
                />
              );
            })}
        </div>

        <div className="flex items-center gap-3 flex-wrap text-[11px] text-white/65 tabular-nums">
          {Object.entries(categoryTotals)
            .sort((a, b) => b[1] - a[1])
            .map(([cat, bytes]) => {
              const meta = getCategoryMeta(cat);
              return (
                <span key={cat} className="inline-flex items-center gap-1.5">
                  <span className={`h-2 w-2 rounded-full ${meta.barClass}`} />
                  <span>{meta.label}:</span>
                  <strong className="text-white/90 font-medium">
                    {formatBytes(bytes)}
                  </strong>
                </span>
              );
            })}
        </div>
      </div>

      {/* Top Heavy Folders Leaderboard */}
      <div className="space-y-2">
        <h4 className="text-[11.5px] font-semibold text-white/55 px-1">
          Top Heavy Folders ({overview.buckets.length})
        </h4>

        <div className="mac-group divide-y divide-white/[0.06]">
          {overview.buckets.map((bucket) => {
            const meta = getCategoryMeta(bucket.category);
            const Icon = meta.icon;
            const relPct = Math.min(100, (bucket.size_bytes / maxBucketBytes) * 100);

            return (
              <div
                key={bucket.id}
                className="px-4 py-3 hover:bg-white/[0.03] transition-colors space-y-2"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div className="h-7 w-7 rounded-[7px] bg-white/[0.05] border border-white/[0.08] flex items-center justify-center flex-shrink-0 text-white/75">
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[13px] font-medium text-white/92 truncate">
                          {bucket.name}
                        </span>
                        <Badge variant={meta.badgeVariant}>{meta.label}</Badge>
                      </div>
                      <span className="text-[11px] text-white/35 font-mono truncate block">
                        {bucket.path}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-[13px] font-semibold text-white/90 tabular-nums mr-1">
                      {formatBytes(bucket.size_bytes)}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => openSpaceLensAt(bucket.path)}
                    >
                      <PieChart className="h-3.5 w-3.5 text-[#30d158]" />
                      Inspect
                    </Button>
                    <button
                      type="button"
                      title={revealLabel}
                      onClick={() => revealInFileManager(bucket.path)}
                      className="h-7 w-7 rounded-[6px] flex items-center justify-center text-white/40 hover:bg-white/[0.08] hover:text-white/90 transition-colors cursor-pointer"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <ProgressBar value={relPct} color={meta.progressColor} size="xs" />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
