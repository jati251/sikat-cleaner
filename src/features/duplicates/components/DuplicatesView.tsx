import React from "react";
import { useDuplicatesQuery } from "../api";
import { useCleanMutation } from "@/features/smart-scan/api";
import { useAppStore } from "@/stores/useAppStore";
import { useItemSelection } from "@/hooks/useItemSelection";
import { ViewHeader } from "@/components/ui/ViewHeader";
import { LoadingState } from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/ui/EmptyState";
import { TopProgressBar } from "@/components/ui/TopProgressBar";
import { OperationProgressModal } from "@/components/ui/OperationProgressModal";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Checkbox } from "@/components/ui/Checkbox";
import { formatBytes, formatTimestamp } from "@/utils/formatters";
import { revealInFileManager } from "@/services/tauri";
import { usePlatform } from "@/context/PlatformContext";
import { DuplicateFile } from "@/types";
import {
  Copy,
  RefreshCw,
  Trash2,
  Sparkles,
  ExternalLink,
  AlertTriangle,
  Search,
} from "lucide-react";

const MIN_SIZE_OPTIONS = [1, 10, 50, 100];

export const DuplicatesView: React.FC = () => {
  const { platform, revealLabel } = usePlatform();
  const [targetDirInput, setTargetDirInput] = React.useState("");
  const [activeTargetDir, setActiveTargetDir] = React.useState<string | undefined>(undefined);
  const [minSizeMb, setMinSizeMb] = React.useState<number>(1);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<{
    text: string;
    variant: "danger" | "warn";
  } | null>(null);

  const {
    data: summary,
    isLoading,
    refetch,
    isRefetching,
    error: scanError,
  } = useDuplicatesQuery(activeTargetDir, minSizeMb);
  const cleanMutation = useCleanMutation();
  const setLastReclaimed = useAppStore((state) => state.setLastReclaimed);

  const groups = React.useMemo(() => summary?.groups ?? [], [summary]);
  const allFiles = React.useMemo<DuplicateFile[]>(
    () => groups.flatMap((g) => g.files),
    [groups]
  );

  const {
    selectedSet,
    toggleItem,
    clearAll,
    setSelectedIds,
    selectedCount,
    totalSelectedBytes,
  } = useItemSelection<DuplicateFile>({
    items: allFiles,
    getItemId: (f) => f.id,
    getItemBytes: (f) => f.size_bytes,
  });

  const handleSmartSelectDuplicates = () => {
    const redundantIds: string[] = [];
    for (const group of groups) {
      for (let i = 1; i < group.files.length; i++) {
        redundantIds.push(group.files[i].id);
      }
    }
    setSelectedIds(redundantIds);
  };

  const handleScanCustomDir = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = targetDirInput.trim();
    setActiveTargetDir(trimmed || undefined);
    clearAll();
  };

  const handleConfirmDelete = async () => {
    const paths = allFiles
      .filter((f) => selectedSet.has(f.id))
      .map((f) => f.path);
    setConfirmOpen(false);
    if (paths.length === 0) return;
    setStatusMessage(null);

    try {
      const res = await cleanMutation.mutateAsync({
        paths,
        useTrash: false,
      });
      clearAll();
      if (res.reclaimed_bytes > 0) {
        setLastReclaimed(res.reclaimed_bytes);
      }
      if (res.failed_items.length > 0) {
        setStatusMessage({
          text: `Completed with ${res.failed_items.length} skipped file(s): ${res.failed_items[0]}`,
          variant: "warn",
        });
      }
    } catch (e) {
      setStatusMessage({
        text: `Failed to remove duplicates: ${String(e)}`,
        variant: "danger",
      });
    }
  };

  return (
    <div className="h-full flex flex-col px-5 py-4 space-y-3.5 overflow-hidden relative">
      <TopProgressBar isLoading={isRefetching} />

      <OperationProgressModal
        isOpen={cleanMutation.isPending}
        title="Removing Duplicate Files"
        stage="Permanently removing redundant duplicate copies…"
        indeterminate={true}
        subdetail={`${selectedCount} copies (${formatBytes(totalSelectedBytes)})`}
      />

      <ViewHeader
        icon={Copy}
        iconColor="text-[#ff9f0a]"
        iconBg="bg-[#ff9f0a]/12 border-[#ff9f0a]/20"
        title="Duplicate Files Finder"
        description="SHA-256 verified duplicate scanner. Keep originals and permanently delete redundant copies."
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleSmartSelectDuplicates}
              disabled={groups.length === 0 || isLoading}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Smart Select
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => refetch()}
              isLoading={isLoading || isRefetching}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Rescan
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => setConfirmOpen(true)}
              disabled={selectedCount === 0 || cleanMutation.isPending}
              isLoading={cleanMutation.isPending}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete ({formatBytes(totalSelectedBytes)})
            </Button>
          </>
        }
      />

      {(scanError || statusMessage) && (
        <ErrorBanner
          message={scanError ? String(scanError) : statusMessage!.text}
          variant={scanError ? "danger" : statusMessage!.variant}
          onDismiss={scanError ? undefined : () => setStatusMessage(null)}
        />
      )}

      {/* Filter & Folder Input Toolbar */}
      <div className="mac-card px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 flex-shrink-0">
        <form onSubmit={handleScanCustomDir} className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/35 pointer-events-none" />
            <input
              type="text"
              placeholder={`Default: Downloads, Docs, Desktop, Pictures (or ${platform.workspace_placeholder})`}
              value={targetDirInput}
              onChange={(e) => setTargetDirInput(e.target.value)}
              className="w-full h-7 bg-black/25 border border-white/[0.1] rounded-[7px] pl-8 pr-2.5 text-[12px] font-mono text-white/90 placeholder-white/30 focus:outline-none focus:border-[#0a84ff]"
            />
          </div>
          <Button type="submit" variant="secondary" size="sm">
            Scan
          </Button>
        </form>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1 bg-black/25 p-0.5 rounded-[7px] border border-white/[0.08]">
            <span className="text-[11px] text-white/40 px-1.5">Min:</span>
            {MIN_SIZE_OPTIONS.map((mb) => (
              <button
                key={mb}
                type="button"
                onClick={() => setMinSizeMb(mb)}
                className={`px-2 py-0.5 rounded-[5px] text-[11.5px] cursor-pointer transition-colors ${
                  minSizeMb === mb
                    ? "bg-[#0a84ff] text-white font-medium"
                    : "text-white/60 hover:text-white/90"
                }`}
              >
                &gt;{mb}MB
              </button>
            ))}
          </div>

          {summary && (
            <div className="text-[12px] text-white/60 flex items-center gap-2 tabular-nums">
              <span>{summary.total_groups} groups</span>
              <span className="text-white/25">•</span>
              <span className="text-[#ff9f0a] font-medium">
                {formatBytes(summary.total_wasted_bytes)} wasted
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Groups List */}
      <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
        {isLoading && !summary ? (
          <LoadingState
            title="Hashing for Duplicates"
            label="Grouping files by size and verifying SHA-256 fingerprints…"
            stages={[
              "Indexing files across Downloads, Documents, Desktop & Pictures…",
              "Grouping files with identical byte lengths…",
              "Running fast 4KB partial SHA-256 pre-filter…",
              "Verifying exact binary matches with full SHA-256…",
            ]}
          />
        ) : groups.length === 0 ? (
          <EmptyState
            title="No Duplicates Found"
            description="No identical files exceeding the size threshold were detected."
          />
        ) : (
          groups.map((group, groupIdx) => (
            <div key={group.hash} className="mac-group overflow-hidden">
              <div className="flex items-center justify-between px-3.5 py-2 bg-white/[0.025] border-b border-white/[0.06]">
                <div className="flex items-center gap-2">
                  <Badge variant="neutral">Group #{groupIdx + 1}</Badge>
                  <span className="text-[12.5px] text-white/80 tabular-nums">
                    {group.files.length} identical copies × {formatBytes(group.size_bytes)}
                  </span>
                </div>
                <span className="text-[12px] font-medium text-[#ff9f0a] tabular-nums">
                  Reclaimable: {formatBytes(group.wasted_bytes)}
                </span>
              </div>

              <div className="divide-y divide-white/[0.05]">
                {group.files.map((file, idx) => {
                  const isSelected = selectedSet.has(file.id);
                  const isOriginal = idx === 0;

                  return (
                    <div
                      key={file.id}
                      onClick={() => toggleItem(file.id)}
                      className={`flex items-center justify-between px-3.5 py-2 cursor-pointer transition-colors gap-3 ${
                        isSelected ? "bg-[#0a84ff]/12" : "hover:bg-white/[0.03]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Checkbox checked={isSelected} onChange={() => toggleItem(file.id)} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-[13px] text-white/90 truncate">{file.name}</span>
                            {isOriginal ? (
                              <Badge variant="emerald">Original</Badge>
                            ) : (
                              <Badge variant="amber">Copy</Badge>
                            )}
                          </div>
                          <p className="text-[11px] font-mono text-white/40 truncate">{file.path}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 flex-shrink-0 tabular-nums">
                        <span className="text-[11.5px] text-white/45">
                          {formatTimestamp(file.last_modified)}
                        </span>
                        <span className="text-[12.5px] font-medium text-white/85">
                          {formatBytes(file.size_bytes)}
                        </span>
                        <button
                          type="button"
                          title={revealLabel}
                          onClick={(e) => {
                            e.stopPropagation();
                            revealInFileManager(file.path);
                          }}
                          className="p-1 rounded-[6px] text-white/40 hover:text-white/90 hover:bg-white/[0.08] cursor-pointer"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      <Modal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={`Permanently Delete ${selectedCount} Duplicate(s)`}
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 p-3 rounded-[9px] bg-[#ff453a]/10 border border-[#ff453a]/25 text-[#ff6961] text-[12.5px]">
            <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
            <span>
              Permanently delete {selectedCount} selected file(s) ({formatBytes(totalSelectedBytes)})? This action cannot be undone.
            </span>
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={handleConfirmDelete}>
              <Trash2 className="h-3.5 w-3.5" />
              Confirm Delete
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
