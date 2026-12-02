import React from "react";
import {
  useRunSafeRepairBundleMutation,
  useThinApfsSnapshotsMutation,
  useRebuildLaunchServicesMutation,
  useRebuildSpotlightMutation,
  useRestartCoreAudioMutation,
  useRestartBluetoothMutation,
  useVerifyBootDiskMutation,
} from "../api";
import { RepairActionResult } from "@/types";
import { toast } from "@/stores/useToastStore";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { OperationProgressModal } from "@/components/ui/OperationProgressModal";
import {
  Sparkles,
  Layers,
  Link2,
  Search,
  Volume2,
  Bluetooth,
  HardDrive,
  CheckCircle2,
  AlertCircle,
  Wrench,
} from "lucide-react";

interface RepairTaskItem {
  id: string;
  title: string;
  description: string;
  actionLabel: string;
  requiresAdmin?: boolean;
  icon: React.ElementType;
  iconColor: string;
  iconBg: string;
  isPending: boolean;
  onRun: () => Promise<void>;
}

export const RepairCenterPanel: React.FC = () => {
  const safeBundleMutation = useRunSafeRepairBundleMutation();
  const thinSnapshotsMutation = useThinApfsSnapshotsMutation();
  const launchServicesMutation = useRebuildLaunchServicesMutation();
  const spotlightMutation = useRebuildSpotlightMutation();
  const coreAudioMutation = useRestartCoreAudioMutation();
  const bluetoothMutation = useRestartBluetoothMutation();
  const verifyDiskMutation = useVerifyBootDiskMutation();

  const [lastResult, setLastResult] = React.useState<RepairActionResult | null>(
    null
  );
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [completedId, setCompletedId] = React.useState<string | null>(null);

  const runAction = async (
    id: string,
    executor: () => Promise<RepairActionResult>
  ) => {
    setErrorMsg(null);
    try {
      const res = await executor();
      setLastResult(res);
      setCompletedId(id);
      if (res.success) {
        toast.success(res.title, res.summary);
      } else {
        toast.warning(res.title, res.summary);
      }
    } catch (e) {
      setErrorMsg(String(e));
      toast.error("Repair Action Failed", String(e));
    }
  };

  const repairTasks: RepairTaskItem[] = [
    {
      id: "thin-snapshots",
      title: "Thin APFS Local Snapshots",
      description:
        "Reclaims hidden 'Purgeable' & Time Machine local snapshots inflating macOS System Data.",
      actionLabel: "Thin Snapshots",
      icon: Layers,
      iconColor: "text-[#5ac8fa]",
      iconBg: "bg-[#5ac8fa]/12 border-[#5ac8fa]/20",
      isPending: thinSnapshotsMutation.isPending,
      onRun: () =>
        runAction("thin-snapshots", () => thinSnapshotsMutation.mutateAsync()),
    },
    {
      id: "launch-services",
      title: "Rebuild LaunchServices Database",
      description:
        "Fixes duplicate 'Open With' menu items, broken file associations, and stale app icons.",
      actionLabel: "Rebuild",
      icon: Link2,
      iconColor: "text-[#bf5af2]",
      iconBg: "bg-[#bf5af2]/12 border-[#bf5af2]/20",
      isPending: launchServicesMutation.isPending,
      onRun: () =>
        runAction("launch-services", () =>
          launchServicesMutation.mutateAsync()
        ),
    },
    {
      id: "verify-disk",
      title: "Verify Boot APFS Volume (Read-Only)",
      description:
        "Non-destructive diskutil integrity check on your startup APFS filesystem.",
      actionLabel: "Verify",
      icon: HardDrive,
      iconColor: "text-[#30d158]",
      iconBg: "bg-[#30d158]/12 border-[#30d158]/20",
      isPending: verifyDiskMutation.isPending,
      onRun: () =>
        runAction("verify-disk", () => verifyDiskMutation.mutateAsync()),
    },
    {
      id: "spotlight-index",
      title: "Rebuild Spotlight Search Index",
      description:
        "Fixes missing Spotlight/Finder search results or stuck mds/spotlightknowledged CPU spikes.",
      actionLabel: "Reindex",
      requiresAdmin: true,
      icon: Search,
      iconColor: "text-[#0a84ff]",
      iconBg: "bg-[#0a84ff]/12 border-[#0a84ff]/20",
      isPending: spotlightMutation.isPending,
      onRun: () =>
        runAction("spotlight-index", () => spotlightMutation.mutateAsync()),
    },
    {
      id: "core-audio",
      title: "Restart CoreAudio Daemon",
      description:
        "Fixes crackling audio, silent outputs, or stuck microphones without rebooting your Mac.",
      actionLabel: "Restart Audio",
      requiresAdmin: true,
      icon: Volume2,
      iconColor: "text-[#ff9f0a]",
      iconBg: "bg-[#ff9f0a]/12 border-[#ff9f0a]/20",
      isPending: coreAudioMutation.isPending,
      onRun: () =>
        runAction("core-audio", () => coreAudioMutation.mutateAsync()),
    },
    {
      id: "bluetooth",
      title: "Reset Bluetooth Daemon",
      description:
        "Recovers flaky AirPods, wireless mouse, or keyboard connections cleanly.",
      actionLabel: "Reset BT",
      requiresAdmin: true,
      icon: Bluetooth,
      iconColor: "text-[#64d2ff]",
      iconBg: "bg-[#64d2ff]/12 border-[#64d2ff]/20",
      isPending: bluetoothMutation.isPending,
      onRun: () => runAction("bluetooth", () => bluetoothMutation.mutateAsync()),
    },
  ];

  return (
    <div className="space-y-4 pb-4">
      <OperationProgressModal
        isOpen={safeBundleMutation.isPending || verifyDiskMutation.isPending}
        title={
          verifyDiskMutation.isPending
            ? "Verifying APFS Boot Volume"
            : "Running Optimize & Repair Routine"
        }
        stage={
          verifyDiskMutation.isPending
            ? "Running read-only diskutil verifyVolume /…"
            : "Flushing DNS, resetting QuickLook & font caches, thinning APFS snapshots…"
        }
        indeterminate={true}
      />

      {errorMsg && (
        <ErrorBanner message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {/* 1-Click Safe Optimize & Repair Routine Hero */}
      <div className="mac-card p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="h-11 w-11 rounded-[11px] bg-[#30d158]/14 border border-[#30d158]/25 text-[#30d158] flex items-center justify-center flex-shrink-0">
            <Wrench className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-[14px] font-semibold text-white/95">
                1-Click Safe Optimize & Repair Routine
              </h3>
              <Badge variant="emerald">Zero Risk</Badge>
            </div>
            <p className="text-[12px] text-white/50 mt-0.5">
              Flushes DNS, resets QuickLook & font caches, thins local APFS snapshots, and releases inactive disk buffers in one pass.
            </p>
          </div>
        </div>

        <Button
          variant="primary"
          size="md"
          onClick={() =>
            runAction("safe-bundle", () => safeBundleMutation.mutateAsync())
          }
          isLoading={safeBundleMutation.isPending}
        >
          <Sparkles className="h-4 w-4" />
          Run Routine
        </Button>
      </div>

      {/* Latest Repair Output Log */}
      {lastResult && (
        <div
          className={`mac-card p-3.5 space-y-2 border ${
            lastResult.success
              ? "border-[#30d158]/25 bg-[#30d158]/[0.05]"
              : "border-[#ff9f0a]/30 bg-[#ff9f0a]/[0.05]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {lastResult.success ? (
                <CheckCircle2 className="h-4 w-4 text-[#30d158] flex-shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 text-[#ff9f0a] flex-shrink-0" />
              )}
              <span className="text-[12.5px] font-semibold text-white/92 truncate">
                {lastResult.title}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLastResult(null)}
              className="text-[11px] text-white/45 hover:text-white cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          <p className="text-[12px] text-white/75">{lastResult.summary}</p>
          {lastResult.details.length > 0 && (
            <div className="rounded-[8px] bg-black/30 border border-white/[0.06] p-2.5 space-y-1 text-[11px] font-mono text-white/65 max-h-36 overflow-y-auto mac-scroll">
              {lastResult.details.map((line, i) => (
                <div key={`${i}-${line.slice(0, 20)}`}>{line}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Targeted macOS Repair Actions */}
      <div className="space-y-2">
        <h3 className="text-[11.5px] font-semibold text-white/55 px-1">
          macOS System Repair Toolkit
        </h3>

        <div className="mac-group divide-y divide-white/[0.06]">
          {repairTasks.map((task) => {
            const Icon = task.icon;
            return (
              <div
                key={task.id}
                className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-white/[0.025] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`h-8 w-8 rounded-[8px] border flex items-center justify-center flex-shrink-0 ${task.iconBg} ${task.iconColor}`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-[13px] font-medium text-white/92">
                        {task.title}
                      </h4>
                      {task.requiresAdmin && <Badge variant="amber">Admin</Badge>}
                    </div>
                    <p className="text-[12px] text-white/50 truncate">
                      {task.description}
                    </p>
                  </div>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={task.onRun}
                  isLoading={task.isPending}
                  className="flex-shrink-0"
                >
                  {completedId === task.id && !task.isPending ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#30d158]" />
                      Done
                    </>
                  ) : (
                    task.actionLabel
                  )}
                </Button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
