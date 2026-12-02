import React from "react";
import {
  useShellProfileQuery,
  useOptimizeShellMutation,
  useRestoreShellMutation,
} from "../api";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { LoadingState } from "@/components/ui/LoadingState";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { revealInFinder } from "@/services/tauriClient";
import { toast } from "@/stores/useToastStore";
import {
  Zap,
  RotateCcw,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  FolderOpen,
  Terminal,
} from "lucide-react";

export const ShellProfilerPanel: React.FC = () => {
  const {
    data: profile,
    isLoading,
    isRefetching,
    refetch,
  } = useShellProfileQuery(true);
  const optimizeMutation = useOptimizeShellMutation();
  const restoreMutation = useRestoreShellMutation();

  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  const handleOptimize = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const updated = await optimizeMutation.mutateAsync();
      const msg = `Optimized ~/.zshrc (backup saved at ~/.zshrc.sikat-backup). New startup time: ${updated.startup_ms} ms.`;
      setSuccessMsg(msg);
      toast.success("~/.zshrc Optimized", `Startup time is now ${updated.startup_ms} ms.`);
    } catch (e) {
      setErrorMsg(`Shell optimization failed: ${String(e)}`);
      toast.error("Shell Optimization Failed", String(e));
    }
  };

  const handleRestore = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const restored = await restoreMutation.mutateAsync();
      const msg = `Restored original ~/.zshrc from backup. Startup time: ${restored.startup_ms} ms.`;
      setSuccessMsg(msg);
      toast.info("~/.zshrc Restored", "Original backup restored.");
    } catch (e) {
      setErrorMsg(`Restore failed: ${String(e)}`);
      toast.error("Restore Failed", String(e));
    }
  };

  if (isLoading) {
    return (
      <LoadingState
        title="Profiling Shell Startup (~/.zshrc)"
        label="Benchmarking `zsh -i -c exit` and scanning for eager loaders…"
      />
    );
  }

  if (!profile) {
    return <ErrorBanner message="Could not inspect shell profile." />;
  }

  const speedColor =
    profile.startup_ms <= 250
      ? "text-[#30d158]"
      : profile.startup_ms <= 600
      ? "text-[#ff9f0a]"
      : "text-[#ff453a]";

  const speedBadge =
    profile.startup_ms <= 250
      ? { label: "Snappy", variant: "emerald" as const }
      : profile.startup_ms <= 600
      ? { label: "Moderate", variant: "amber" as const }
      : { label: "Slow Startup", variant: "rose" as const };

  return (
    <div className="space-y-3.5 pb-2">
      {errorMsg && (
        <ErrorBanner message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {successMsg && (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[9px] bg-[#30d158]/10 border border-[#30d158]/25 text-[#6ee7b7] text-[12px]">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#30d158] flex-shrink-0" />
            {successMsg}
          </span>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-[11px] text-white/50 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Benchmark Hero Card */}
      <div className="mac-card p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="h-12 px-3 rounded-[10px] bg-black/25 border border-white/[0.08] flex flex-col items-center justify-center tabular-nums">
            <span className={`text-[18px] font-bold leading-none ${speedColor}`}>
              {profile.startup_ms}ms
            </span>
            <span className="text-[9.5px] text-white/40 mt-0.5">zsh init</span>
          </div>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-[13.5px] font-semibold text-white/92 flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5 text-[#bf5af2]" />
                Zsh Startup Profiler
              </h4>
              <Badge variant={speedBadge.variant}>{speedBadge.label}</Badge>
            </div>
            <p className="text-[11.5px] text-white/45 font-mono mt-0.5">
              {profile.zshrc_path}
              {profile.has_backup ? " · backup available" : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => revealInFinder(profile.zshrc_path)}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Reveal
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => refetch()}
            isLoading={isRefetching}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-Benchmark
          </Button>
          {profile.has_backup && (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleRestore}
              isLoading={restoreMutation.isPending}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restore Backup
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            disabled={!profile.can_auto_optimize || optimizeMutation.isPending}
            isLoading={optimizeMutation.isPending}
            onClick={handleOptimize}
          >
            <Zap className="h-3.5 w-3.5" />
            Optimize ~/.zshrc
          </Button>
        </div>
      </div>

      {/* Detected Shell Bottlenecks */}
      {profile.bottlenecks.length === 0 ? (
        <div className="mac-card p-4 flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 text-[#30d158] flex-shrink-0" />
          <div>
            <p className="text-[13px] font-medium text-white/92">
              No shell startup bottlenecks found in ~/.zshrc
            </p>
            <p className="text-[12px] text-white/50">
              No eager NVM/SDKMAN loaders, blocking Oh-My-Zsh auto-updates, or duplicate PATH exports detected.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <h4 className="text-[11.5px] font-semibold text-white/55 px-1">
            Detected ~/.zshrc Bottlenecks ({profile.bottlenecks.length})
          </h4>
          <div className="mac-group divide-y divide-white/[0.06]">
            {profile.bottlenecks.map((b) => (
              <div
                key={b.id}
                className="px-4 py-3 flex items-start gap-3 hover:bg-white/[0.025] transition-colors"
              >
                <AlertTriangle
                  className={`h-4 w-4 mt-0.5 flex-shrink-0 ${
                    b.severity === "high"
                      ? "text-[#ff453a]"
                      : b.severity === "medium"
                      ? "text-[#ff9f0a]"
                      : "text-[#5ac8fa]"
                  }`}
                />
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[13px] font-medium text-white/92">
                      {b.title}
                    </span>
                    <Badge
                      variant={
                        b.severity === "high"
                          ? "rose"
                          : b.severity === "medium"
                          ? "amber"
                          : "cyan"
                      }
                    >
                      {b.severity}
                    </Badge>
                    {b.line_number && (
                      <span className="text-[11px] font-mono text-white/40">
                        Line {b.line_number}
                      </span>
                    )}
                  </div>
                  <p className="text-[12px] text-white/55">{b.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
