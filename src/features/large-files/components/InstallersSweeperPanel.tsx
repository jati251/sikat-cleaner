import React from "react";
import { useInstallersSweeperQuery } from "../api";
import { useCleanMutation } from "@/features/smart-scan/api";
import { useAppStore } from "@/stores/useAppStore";
import { useItemSelection } from "@/hooks/useItemSelection";
import { LargeFileItem } from "@/types";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Checkbox } from "@/components/ui/Checkbox";
import { Modal } from "@/components/ui/Modal";
import { LoadingState } from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { formatBytes, formatTimestamp } from "@/utils/formatters";
import { revealInFileManager } from "@/services/tauri";
import { usePlatform } from "@/context/PlatformContext";
import {
  Disc,
  Archive,
  Trash2,
  FolderOpen,
  RefreshCw,
  CheckSquare,
} from "lucide-react";

const FALLBACK_INSTALLER_EXTS = [
  "dmg",
  "pkg",
  "mpkg",
  "exe",
  "msi",
  "msix",
  "appx",
  "iso",
  "xip",
  "img",
];

export const InstallersSweeperPanel: React.FC = () => {
  const { platform, revealLabel } = usePlatform();
  const {
    data: items = [],
    isLoading,
    isRefetching,
    refetch,
  } = useInstallersSweeperQuery(true);
  const cleanMutation = useCleanMutation();
  const setLastReclaimed = useAppStore((s) => s.setLastReclaimed);

  const [useTrash, setUseTrash] = React.useState(true);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const installerExts = React.useMemo(
    () =>
      new Set(
        (platform.installer_extensions.length > 0
          ? platform.installer_extensions
          : FALLBACK_INSTALLER_EXTS
        ).map((e) => e.toLowerCase())
      ),
    [platform.installer_extensions]
  );

  const {
    selectedSet,
    toggleItem,
    selectAll,
    clearAll,
    isAllSelected,
    selectedCount,
    totalSelectedBytes,
    setSelectedIds,
  } = useItemSelection<LargeFileItem>({
    items,
    getItemId: (f) => f.id,
    getItemBytes: (f) => f.size_bytes,
  });

  const installerItems = React.useMemo(
    () => items.filter((i) => installerExts.has(i.extension.toLowerCase())),
    [items, installerExts]
  );

  const selectOnlyInstallers = () => {
    setSelectedIds(installerItems.map((item) => item.id));
  };

  const handleCleanSelected = async () => {
    const paths = items
      .filter((i) => selectedSet.has(i.id))
      .map((i) => i.path);
    if (paths.length === 0) return;
    setConfirmOpen(false);
    setErrorMsg(null);
    try {
      const res = await cleanMutation.mutateAsync({ paths, useTrash });
      clearAll();
      if (res.reclaimed_bytes > 0) {
        setLastReclaimed(res.reclaimed_bytes);
      }
      if (res.failed_items.length > 0) {
        setErrorMsg(`Skipped ${res.failed_items.length} file(s): ${res.failed_items[0]}`);
      }
    } catch (e) {
      setErrorMsg(String(e));
    }
  };

  if (isLoading) {
    return (
      <LoadingState
        title="Sweeping Installers & Archives"
        label={`Scanning Downloads, Desktop & Documents for ${platform.installer_label}, .iso, .zip & .tar files (≥5 MB)…`}
      />
    );
  }

  const totalBytes = items.reduce((acc, i) => acc + i.size_bytes, 0);

  return (
    <div className="space-y-3 pb-4">
      {errorMsg && (
        <ErrorBanner message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {/* Action Bar */}
      <div className="mac-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-[8px] bg-[#ff9f0a]/12 border border-[#ff9f0a]/20 text-[#ff9f0a] flex items-center justify-center flex-shrink-0">
            <Disc className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-[13px] font-medium text-white/92 tabular-nums">
              {items.length} Installer & Archive File(s) · {formatBytes(totalBytes)}
            </h4>
            <p className="text-[11.5px] text-white/45">
              Forgotten {platform.installer_label}, .iso, .zip & .tar files in Downloads, Desktop & Documents (≥5 MB).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <label className="inline-flex items-center gap-1.5 text-[11.5px] text-white/65 cursor-pointer select-none px-2 py-1 rounded-[6px] bg-white/[0.04] border border-white/[0.08]">
            <input
              type="checkbox"
              checked={useTrash}
              onChange={(e) => setUseTrash(e.target.checked)}
              className="accent-[#30d158] cursor-pointer"
            />
            Move to {platform.trash_name} (Safe)
          </label>

          {installerItems.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={selectOnlyInstallers}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              Select {platform.installer_label} ({installerItems.length})
            </Button>
          )}

          <Button
            variant="secondary"
            size="sm"
            onClick={() => refetch()}
            isLoading={isRefetching}
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>

          <Button
            variant={useTrash ? "primary" : "danger"}
            size="sm"
            disabled={selectedCount === 0 || cleanMutation.isPending}
            isLoading={cleanMutation.isPending}
            onClick={() => (useTrash ? void handleCleanSelected() : setConfirmOpen(true))}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {useTrash ? platform.trash_name : "Delete"} ({formatBytes(totalSelectedBytes)})
          </Button>
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="No Forgotten Installers Found"
          description={`Your Downloads, Desktop, and Documents folders have no ${platform.installer_label} or large archive files.`}
        />
      ) : (
        <div className="mac-group divide-y divide-white/[0.06]">
          <div className="px-3.5 py-2 bg-white/[0.02] flex items-center justify-between text-[11px] text-white/45">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <Checkbox
                checked={isAllSelected}
                indeterminate={selectedCount > 0 && !isAllSelected}
                onChange={() => (isAllSelected ? clearAll() : selectAll())}
                aria-label="Select all installers and archives"
              />
              <span>Select All ({items.length})</span>
            </label>
            <span className="tabular-nums">
              {selectedCount} selected ({formatBytes(totalSelectedBytes)})
            </span>
          </div>

          {items.map((item) => {
            const isInstaller = installerExts.has(item.extension.toLowerCase());
            return (
              <div
                key={item.id}
                className="flex items-center justify-between px-3.5 py-2.5 hover:bg-white/[0.03] transition-colors gap-3"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <Checkbox
                    checked={selectedSet.has(item.id)}
                    onChange={() => toggleItem(item.id)}
                    aria-label={`Select ${item.name}`}
                  />
                  <div
                    className={`h-8 w-8 rounded-[8px] border flex items-center justify-center flex-shrink-0 ${
                      isInstaller
                        ? "bg-[#ff453a]/12 border-[#ff453a]/20 text-[#ff6961]"
                        : "bg-[#ff9f0a]/12 border-[#ff9f0a]/20 text-[#ff9f0a]"
                    }`}
                  >
                    {isInstaller ? (
                      <Disc className="h-4 w-4" />
                    ) : (
                      <Archive className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[13px] font-medium text-white/92 truncate">
                        {item.name}
                      </span>
                      <Badge variant={isInstaller ? "rose" : "amber"}>
                        .{item.extension.toUpperCase()}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-white/40 font-mono truncate">
                      {item.path}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 flex-shrink-0 tabular-nums">
                  <span className="text-[11px] text-white/40 hidden sm:inline">
                    {formatTimestamp(item.last_modified)}
                  </span>
                  <span className="text-[12.5px] font-semibold text-white/90 w-20 text-right">
                    {formatBytes(item.size_bytes)}
                  </span>
                  <button
                    type="button"
                    title={revealLabel}
                    onClick={() => revealInFileManager(item.path)}
                    className="h-7 w-7 rounded-[6px] flex items-center justify-center text-white/40 hover:bg-white/[0.08] hover:text-white/90 transition-colors cursor-pointer"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Modal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Permanently Delete Selected Files?"
      >
        <div className="space-y-4">
          <p className="text-[13px] text-white/75 leading-relaxed">
            You are about to permanently delete{" "}
            <span className="font-semibold text-white">{selectedCount}</span>{" "}
            installer/archive file(s) totaling{" "}
            <span className="font-semibold text-[#ff6961]">
              {formatBytes(totalSelectedBytes)}
            </span>
            . This bypasses {platform.trash_name} and cannot be undone.
          </p>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
            <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              isLoading={cleanMutation.isPending}
              onClick={() => void handleCleanSelected()}
            >
              Delete Permanently
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
