import React from "react";
import { useRuntimeVersionsQuery, RUNTIME_VERSIONS_QUERY_KEY } from "../api";
import { useCleanMutation } from "@/features/smart-scan/api";
import { useAppStore } from "@/stores/useAppStore";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Checkbox } from "@/components/ui/Checkbox";
import { LoadingState } from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { formatBytes } from "@/utils/formatters";
import { revealInFileManager } from "@/services/tauri";
import { usePlatform } from "@/context/PlatformContext";
import { Trash2, Lock, FolderOpen, Layers } from "lucide-react";

export const RuntimeVersionsPanel: React.FC = () => {
  const queryClient = useQueryClient();
  const { isWindows, revealLabel } = usePlatform();
  const { data: runtimes = [], isLoading } = useRuntimeVersionsQuery(true);
  const cleanMutation = useCleanMutation();
  const setLastReclaimed = useAppStore((s) => s.setLastReclaimed);

  const [selectedPaths, setSelectedPaths] = React.useState<Set<string>>(
    () => new Set()
  );
  const [statusError, setStatusError] = React.useState<string | null>(null);

  const togglePath = (path: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const removableRuntimes = React.useMemo(
    () => runtimes.filter((r) => !r.is_active),
    [runtimes]
  );

  const selectedBytes = React.useMemo(
    () =>
      runtimes
        .filter((r) => selectedPaths.has(r.path))
        .reduce((acc, r) => acc + r.size_bytes, 0),
    [runtimes, selectedPaths]
  );

  const selectAllInactive = () => {
    setSelectedPaths(new Set(removableRuntimes.map((r) => r.path)));
  };

  const clearSelection = () => setSelectedPaths(new Set());

  const handlePruneSelected = async () => {
    const paths = Array.from(selectedPaths);
    if (paths.length === 0) return;
    setStatusError(null);
    try {
      const res = await cleanMutation.mutateAsync({ paths, useTrash: false });
      setSelectedPaths(new Set());
      if (res.reclaimed_bytes > 0) {
        setLastReclaimed(res.reclaimed_bytes);
      }
      if (res.failed_items.length > 0) {
        setStatusError(`Some versions failed to remove: ${res.failed_items[0]}`);
      }
      await queryClient.invalidateQueries({ queryKey: RUNTIME_VERSIONS_QUERY_KEY });
    } catch (e) {
      setStatusError(`Prune error: ${String(e)}`);
    }
  };

  if (isLoading) {
    return (
      <LoadingState
        title="Scanning Installed Runtime Versions"
        label={
          isWindows
            ? "Inspecting nvm-windows, fnm, rustup toolchains, and SDKMAN candidates…"
            : "Inspecting ~/.nvm, ~/.fnm, ~/.rustup/toolchains, and ~/.sdkman/candidates…"
        }
      />
    );
  }

  if (runtimes.length === 0) {
    return (
      <EmptyState
        title="No Version Manager Runtimes Found"
        description="No NVM, fnm, Rustup, or SDKMAN installations were detected."
      />
    );
  }

  const totalSize = runtimes.reduce((acc, r) => acc + r.size_bytes, 0);

  return (
    <div className="space-y-3 pb-2">
      {statusError && (
        <ErrorBanner
          message={statusError}
          onDismiss={() => setStatusError(null)}
        />
      )}

      <div className="mac-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-[8px] bg-[#bf5af2]/12 border border-[#bf5af2]/20 text-[#bf5af2] flex items-center justify-center">
            <Layers className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-[13px] font-medium text-white/92">
              {runtimes.length} Installed Runtime Version(s) ({formatBytes(totalSize)})
            </h4>
            <p className="text-[11.5px] text-white/45">
              Active/default versions are locked to prevent breaking your current dev setup.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {selectedPaths.size > 0 ? (
            <Button variant="secondary" size="sm" onClick={clearSelection}>
              Clear ({selectedPaths.size})
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              disabled={removableRuntimes.length === 0}
              onClick={selectAllInactive}
            >
              Select All Unused ({removableRuntimes.length})
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            disabled={selectedPaths.size === 0 || cleanMutation.isPending}
            isLoading={cleanMutation.isPending}
            onClick={handlePruneSelected}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Prune ({formatBytes(selectedBytes)})
          </Button>
        </div>
      </div>

      <div className="mac-group divide-y divide-white/[0.06]">
        {runtimes.map((rt) => {
          const isChecked = selectedPaths.has(rt.path);
          const managerBadge =
            rt.manager === "nvm"
              ? "emerald"
              : rt.manager === "rustup"
              ? "amber"
              : "cyan";

          return (
            <div
              key={rt.id}
              className="flex items-center justify-between px-3.5 py-2.5 hover:bg-white/[0.03] transition-colors gap-3"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {rt.is_active ? (
                  <div
                    title="Active/Default version is protected"
                    className="h-4 w-4 flex items-center justify-center text-[#30d158] flex-shrink-0"
                  >
                    <Lock className="h-3.5 w-3.5" />
                  </div>
                ) : (
                  <Checkbox
                    checked={isChecked}
                    onChange={() => togglePath(rt.path)}
                    aria-label={`Select ${rt.name}`}
                  />
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[13px] font-medium text-white/92 truncate">
                      {rt.name}
                    </span>
                    <Badge variant={managerBadge}>{rt.manager.toUpperCase()}</Badge>
                    {rt.is_active && <Badge variant="emerald">Active / Default</Badge>}
                  </div>
                  <p className="text-[11px] text-white/35 font-mono truncate select-text">
                    {rt.path}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 flex-shrink-0">
                <span className="text-[12.5px] font-semibold text-white/85 tabular-nums">
                  {formatBytes(rt.size_bytes)}
                </span>
                <button
                  type="button"
                  title={revealLabel}
                  onClick={() => revealInFileManager(rt.path)}
                  className="h-7 w-7 rounded-[6px] flex items-center justify-center text-white/40 hover:bg-white/[0.08] hover:text-white/90 transition-colors cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
