import React from "react";
import {
  useSystemDataXrayQuery,
  useRunRepairTaskMutation,
  useOpenSystemSettingsMutation,
} from "../api";
import { usePlatform } from "@/context/PlatformContext";
import { SystemDataBucket } from "@/types";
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
  Package,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
} from "lucide-react";

const BUCKET_ICON_MAP: Record<string, React.ElementType> = {
  sparkles: Sparkles,
  "folder-clock": FolderClock,
  smartphone: Smartphone,
  cpu: Cpu,
  "file-text": FileText,
  package: Package,
  database: Database,
};

const BUCKET_ICON_COLOR: Record<SystemDataBucket["color"], string> = {
  purple: "text-[#bf5af2]",
  cyan: "text-[#5ac8fa]",
  rose: "text-[#ff6961]",
  amber: "text-[#ff9f0a]",
  emerald: "text-[#30d158]",
};

export const SystemDataXrayPanel: React.FC = () => {
  const { platform, isWindows } = usePlatform();
  const {
    data: xray,
    isLoading,
    isRefetching,
    refetch,
  } = useSystemDataXrayQuery(true);
  const runRepairTaskMutation = useRunRepairTaskMutation();
  const openSettingsMutation = useOpenSystemSettingsMutation();
  const [notice, setNotice] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const handleSnapshotAction = async (actionId: string) => {
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await runRepairTaskMutation.mutateAsync(actionId);
      setNotice(res.summary);
    } catch (e) {
      setErrorMsg(String(e));
    }
  };

  if (isLoading) {
    return (
      <LoadingState
        title={`Scanning ${platform.os_label} System Data Buckets`}
        label={
          isWindows
            ? "Inspecting WinSxS, SoftwareDistribution, pagefile/hiberfil, Installer, and Shadow Copies…"
            : "Inspecting APFS snapshots, swapfiles, /private/var/folders, and AssetsV2…"
        }
      />
    );
  }

  if (!xray) {
    return <ErrorBanner message="Could not scan System Data buckets." />;
  }

  const total = Math.max(xray.total_accounted_bytes, 1);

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
            <p className="text-[12px] text-white/50">{xray.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => openSettingsMutation.mutate("storage")}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {xray.storage_settings_label}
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

      {/* Snapshots / Shadow Copies Card */}
      {xray.snapshots && (
        <div className="mac-card p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[#5ac8fa]" />
              <h4 className="text-[13px] font-semibold text-white/92">
                {xray.snapshots.title}
              </h4>
              <Badge
                variant={xray.snapshots.items.length > 0 ? "amber" : "emerald"}
              >
                {xray.snapshots.items.length} snapshot
                {xray.snapshots.items.length === 1 ? "" : "s"}
              </Badge>
            </div>
            {xray.snapshots.action_label && xray.snapshots.action_id && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  handleSnapshotAction(xray.snapshots!.action_id!)
                }
                isLoading={runRepairTaskMutation.isPending}
              >
                {xray.snapshots.action_label}
              </Button>
            )}
          </div>

          {xray.snapshots.items.length === 0 ? (
            <p className="text-[12px] text-white/45">
              {xray.snapshots.empty_message}
            </p>
          ) : (
            <div className="rounded-[8px] bg-black/25 border border-white/[0.06] p-2.5 space-y-1 text-[11px] font-mono text-white/65 max-h-28 overflow-y-auto mac-scroll">
              {xray.snapshots.items.map((snap) => (
                <div key={snap}>{snap}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* System Buckets Breakdown */}
      <div className="mac-group divide-y divide-white/[0.06]">
        {xray.buckets.map((bucket) => {
          const Icon = BUCKET_ICON_MAP[bucket.icon] ?? Database;
          const iconColor =
            BUCKET_ICON_COLOR[bucket.color] ?? "text-[#5ac8fa]";
          const pct = Math.min(100, (bucket.size_bytes / total) * 100);
          return (
            <div key={bucket.id} className="px-4 py-3.5 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`h-4 w-4 flex-shrink-0 ${iconColor}`} />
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
                  {formatBytes(bucket.size_bytes)}
                </span>
              </div>

              <ProgressBar value={pct} color={bucket.color} size="xs" />

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-[11.5px] text-white/50">{bucket.tip}</p>
                {bucket.settings_pane && bucket.settings_label && (
                  <button
                    type="button"
                    onClick={() =>
                      openSettingsMutation.mutate(bucket.settings_pane!)
                    }
                    className="text-[11px] text-[#5ac8fa] hover:underline flex items-center gap-1 cursor-pointer flex-shrink-0"
                  >
                    {bucket.settings_label} <ExternalLink className="h-3 w-3" />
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
