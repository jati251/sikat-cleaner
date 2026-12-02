import React from "react";
import {
  useRepairTasksQuery,
  useRunRepairTaskMutation,
  useRunSafeRepairBundleMutation,
} from "../api";
import { RepairActionResult, RepairTaskMeta } from "@/types";
import { usePlatform } from "@/context/PlatformContext";
import { toast } from "@/stores/useToastStore";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { LoadingState } from "@/components/ui/LoadingState";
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

const TASK_ICON_MAP: Record<string, React.ElementType> = {
  layers: Layers,
  "link-2": Link2,
  "hard-drive": HardDrive,
  search: Search,
  "volume-2": Volume2,
  bluetooth: Bluetooth,
  sparkles: Sparkles,
  wrench: Wrench,
};

const TASK_COLOR_MAP: Record<
  RepairTaskMeta["color"],
  { iconColor: string; iconBg: string }
> = {
  cyan: {
    iconColor: "text-[#5ac8fa]",
    iconBg: "bg-[#5ac8fa]/12 border-[#5ac8fa]/20",
  },
  purple: {
    iconColor: "text-[#bf5af2]",
    iconBg: "bg-[#bf5af2]/12 border-[#bf5af2]/20",
  },
  emerald: {
    iconColor: "text-[#30d158]",
    iconBg: "bg-[#30d158]/12 border-[#30d158]/20",
  },
  blue: {
    iconColor: "text-[#0a84ff]",
    iconBg: "bg-[#0a84ff]/12 border-[#0a84ff]/20",
  },
  amber: {
    iconColor: "text-[#ff9f0a]",
    iconBg: "bg-[#ff9f0a]/12 border-[#ff9f0a]/20",
  },
  sky: {
    iconColor: "text-[#64d2ff]",
    iconBg: "bg-[#64d2ff]/12 border-[#64d2ff]/20",
  },
};

const MODAL_TASK_IDS = new Set([
  "verify_boot_disk",
  "dism_component_cleanup",
  "clean_windows_update_cache",
]);

export const RepairCenterPanel: React.FC = () => {
  const { platform, isWindows } = usePlatform();
  const { data: repairTasks = [], isLoading: isTasksLoading } =
    useRepairTasksQuery(true);
  const safeBundleMutation = useRunSafeRepairBundleMutation();
  const runTaskMutation = useRunRepairTaskMutation();

  const [lastResult, setLastResult] = React.useState<RepairActionResult | null>(
    null
  );
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [completedId, setCompletedId] = React.useState<string | null>(null);
  const [activeTask, setActiveTask] = React.useState<RepairTaskMeta | null>(
    null
  );

  const runAction = async (
    id: string,
    executor: () => Promise<RepairActionResult>,
    taskMeta?: RepairTaskMeta
  ) => {
    setErrorMsg(null);
    if (taskMeta) setActiveTask(taskMeta);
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
    } finally {
      setActiveTask(null);
    }
  };

  const showProgressModal =
    safeBundleMutation.isPending ||
    (runTaskMutation.isPending &&
      Boolean(activeTask && MODAL_TASK_IDS.has(activeTask.id)));

  return (
    <div className="space-y-4 pb-4">
      <OperationProgressModal
        isOpen={showProgressModal}
        title={
          activeTask
            ? activeTask.title
            : `Running ${platform.os_label} Optimize & Repair Routine`
        }
        stage={
          activeTask
            ? activeTask.progress_stage
            : isWindows
            ? "Flushing DNS, rebuilding thumbnail & icon caches, cleaning temp files, and trimming memory…"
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
                1-Click Safe Optimize &amp; Repair Routine
              </h3>
              <Badge variant="emerald">Zero Risk</Badge>
            </div>
            <p className="text-[12px] text-white/50 mt-0.5">
              {isWindows
                ? "Flushes DNS, resets thumbnail & icon caches, cleans safe user temp files, and trims idle memory working sets in one pass."
                : "Flushes DNS, resets QuickLook & font caches, thins local APFS snapshots, and releases inactive disk buffers in one pass."}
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

      {/* Data-Driven OS Repair Toolkit */}
      <div className="space-y-2">
        <h3 className="text-[11.5px] font-semibold text-white/55 px-1">
          {platform.os_label} System Repair Toolkit
        </h3>

        {isTasksLoading ? (
          <LoadingState
            title={`Loading ${platform.os_label} Repair Toolkit`}
            label="Preparing native maintenance and repair tasks…"
          />
        ) : (
          <div className="mac-group divide-y divide-white/[0.06]">
            {repairTasks.map((task) => {
              const Icon = TASK_ICON_MAP[task.icon] ?? Wrench;
              const palette =
                TASK_COLOR_MAP[task.color] ?? TASK_COLOR_MAP.cyan;
              const isTaskPending =
                runTaskMutation.isPending &&
                runTaskMutation.variables === task.id;

              return (
                <div
                  key={task.id}
                  className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-white/[0.025] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`h-8 w-8 rounded-[8px] border flex items-center justify-center flex-shrink-0 ${palette.iconBg} ${palette.iconColor}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-[13px] font-medium text-white/92">
                          {task.title}
                        </h4>
                        {task.requires_admin && (
                          <Badge variant="amber">Admin</Badge>
                        )}
                      </div>
                      <p className="text-[12px] text-white/50 truncate">
                        {task.description}
                      </p>
                    </div>
                  </div>

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      runAction(
                        task.id,
                        () => runTaskMutation.mutateAsync(task.id),
                        task
                      )
                    }
                    isLoading={isTaskPending}
                    disabled={runTaskMutation.isPending && !isTaskPending}
                    className="flex-shrink-0"
                  >
                    {completedId === task.id && !isTaskPending ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#30d158]" />
                        Done
                      </>
                    ) : (
                      task.action_label
                    )}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
