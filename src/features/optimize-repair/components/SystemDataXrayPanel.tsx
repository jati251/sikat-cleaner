import React from "react";
import {
  useSystemDataXrayQuery,
  useThinApfsSnapshotsMutation,
} from "../api";
import { useOpenSystemSettingsMutation } from "@/features/performance/api";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { LoadingState } from "@/components/ui/LoadingState";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { formatBytes } from "@/utils/formatters";
import {
  Database,
  Layers,
  Cpu,
  FolderClock,
  FileText,
  Sparkles,
  Smartphone,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
} from "lucide-react";

export const SystemDataXrayPanel: React.FC = () => {
  const {
    data: xray,
    isLoading,
    isRefetching,
    refetch,
  } = useSystemDataXrayQuery(true);
  const thinMutation = useThinApfsSnapshotsMutation();
  const openSettingsMutation = useOpenSystemSettingsMutation();
  const [notice, setNotice] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const handleThinSnapshots = async () => {
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await thinMutation.mutateAsync();
      setNotice(res.summary);
    } catch (e) {
      setErrorMsg(String(e));
    }
  };

  if (isLoading) {
    return (
      <LoadingState
        title="Scanning macOS System Data Buckets"
        label="Inspecting APFS snapshots, swapfiles, /private/var/folders, and AssetsV2…"
      />
    );
  }

  if (!xray) {
    return <ErrorBanner message="Could not scan System Data buckets." />;
  }

  const total = Math.max(xray.total_accounted_bytes, 1);

  const buckets = [
    {
      id: "assets-v2",
      title: "Apple Intelligence, Siri & Wallpaper Assets",
      path: "/System/Library/AssetsV2",
      bytes: xray.system_assets_bytes,
      color: "purple" as const,
      icon: Sparkles,
      iconColor: "text-[#bf5af2]",
      tip: "Managed by macOS. Disable unused Apple Intelligence models or dynamic aerial wallpapers in System Settings to reclaim space.",
      settingsPane: "siri",
      settingsLabel: "Open Siri & Apple Intelligence",
    },
    {
      id: "var-folders",
      title: "Per-User macOS Temporary & App Caches",
      path: "/private/var/folders",
      bytes: xray.var_folders_bytes,
      color: "cyan" as const,
      icon: FolderClock,
      iconColor: "text-[#5ac8fa]",
      tip: "Runtime temp files & compiled shader caches. Rebooting your Mac safely clears stale entries here.",
    },
    ...(xray.core_simulator_bytes > 10 * 1024 * 1024
      ? [
          {
            id: "core-simulator",
            title: "System iOS Simulator Runtimes & dyld Caches",
            path: "/Library/Developer/CoreSimulator",
            bytes: xray.core_simulator_bytes,
            color: "rose" as const,
            icon: Smartphone,
            iconColor: "text-[#ff6961]",
            tip: "Protected by macOS SIP/TCC from direct rm. Remove cleanly via System Settings → General → Storage → Developer (or `xcrun simctl runtime delete all`).",
            settingsPane: "storage",
            settingsLabel: "Open Storage → Developer",
          },
        ]
      : []),
    {
      id: "swap-vm",
      title: "Virtual Memory Swap & Sleep Image",
      path: "/private/var/vm",
      bytes: xray.swap_vm_bytes,
      color: "amber" as const,
      icon: Cpu,
      iconColor: "text-[#ff9f0a]",
      tip: "Grows when RAM is full (especially on 8 GB Macs). Closing heavy Electron/browser tabs or rebooting resets swapfiles.",
    },
    {
      id: "var-log",
      title: "System Diagnostic & Unified Logs",
      path: "/private/var/log",
      bytes: xray.system_logs_bytes,
      color: "emerald" as const,
      icon: FileText,
      iconColor: "text-[#30d158]",
      tip: "Rotated automatically by macOS.",
    },
  ];

  return (
    <div className="space-y-4 pb-4">
      {errorMsg && (
        <ErrorBanner message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {notice && (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-[9px] bg-[#30d158]/10 border border-[#30d158]/25 text-[#6ee7b7] text-[12px]">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#30d158] flex-shrink-0" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[11px] text-white/50 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Header Summary */}
      <div className="mac-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-[10px] bg-[#0a84ff]/12 border border-[#0a84ff]/20 text-[#0a84ff] flex items-center justify-center flex-shrink-0">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-[14px] font-semibold text-white/95">
              System Data X-Ray · {formatBytes(xray.total_accounted_bytes)} Inspected
            </h3>
            <p className="text-[12px] text-white/50">
              See what hides inside macOS &ldquo;System Data&rdquo; and how to safely shrink it.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => openSettingsMutation.mutate("storage")}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            macOS Storage
          </Button>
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
      </div>

      {/* APFS Local Snapshots Card */}
      <div className="mac-card p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#5ac8fa]" />
            <h4 className="text-[13px] font-semibold text-white/92">
              APFS Local Time Machine Snapshots
            </h4>
            <Badge
              variant={xray.apfs_snapshots.length > 0 ? "amber" : "emerald"}
            >
              {xray.apfs_snapshots.length} snapshot
              {xray.apfs_snapshots.length === 1 ? "" : "s"}
            </Badge>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleThinSnapshots}
            isLoading={thinMutation.isPending}
          >
            Thin Snapshots
          </Button>
        </div>

        {xray.apfs_snapshots.length === 0 ? (
          <p className="text-[12px] text-white/45">
            No local APFS snapshots are holding extra purgeable disk space right now.
          </p>
        ) : (
          <div className="rounded-[8px] bg-black/25 border border-white/[0.06] p-2.5 space-y-1 text-[11px] font-mono text-white/65 max-h-28 overflow-y-auto mac-scroll">
            {xray.apfs_snapshots.map((snap) => (
              <div key={snap}>{snap}</div>
            ))}
          </div>
        )}
      </div>

      {/* System Buckets Breakdown */}
      <div className="mac-group divide-y divide-white/[0.06]">
        {buckets.map((bucket) => {
          const Icon = bucket.icon;
          const pct = Math.min(100, (bucket.bytes / total) * 100);
          return (
            <div key={bucket.id} className="px-4 py-3.5 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`h-4 w-4 flex-shrink-0 ${bucket.iconColor}`} />
                  <div className="min-w-0">
                    <span className="text-[13px] font-medium text-white/92 block truncate">
                      {bucket.title}
                    </span>
                    <span className="text-[11px] text-white/40 font-mono">
                      {bucket.path}
                    </span>
                  </div>
                </div>
                <span className="text-[13.5px] font-semibold text-white/90 tabular-nums flex-shrink-0">
                  {formatBytes(bucket.bytes)}
                </span>
              </div>

              <ProgressBar value={pct} color={bucket.color} size="xs" />

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-[11.5px] text-white/50">{bucket.tip}</p>
                {bucket.settingsPane && bucket.settingsLabel && (
                  <button
                    type="button"
                    onClick={() =>
                      openSettingsMutation.mutate(bucket.settingsPane!)
                    }
                    className="text-[11px] text-[#5ac8fa] hover:underline flex items-center gap-1 cursor-pointer flex-shrink-0"
                  >
                    {bucket.settingsLabel} <ExternalLink className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
