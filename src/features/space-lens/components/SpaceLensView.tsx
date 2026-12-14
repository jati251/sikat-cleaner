import React from "react";
import {
  useFolderLensQuery,
  useLargeFilesQuery,
  useFullDiskAccessQuery,
} from "../api";
import { useCleanMutation } from "@/features/smart-scan/api";
import { useAppStore } from "@/stores/useAppStore";
import { ViewHeader } from "@/components/ui/ViewHeader";
import { LoadingState } from "@/components/ui/LoadingState";
import { TopProgressBar } from "@/components/ui/TopProgressBar";
import { OperationProgressModal } from "@/components/ui/OperationProgressModal";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatBytes } from "@/utils/formatters";
import { openFullDiskAccessSettings } from "@/services/tauri";
import { usePlatform } from "@/context/PlatformContext";
import { LensNode } from "@/types";
import { SpaceLensBubbleMap } from "./SpaceLensBubbleMap";
import { SpaceLensBreadcrumbs } from "./SpaceLensBreadcrumbs";
import { SpaceLensDetailSidebar } from "./SpaceLensDetailSidebar";
import { SpaceLensPermissionDenied } from "./SpaceLensPermissionDenied";
import { SpaceLensLargeFilesList } from "./SpaceLensLargeFilesList";
import {
  PieChart,
  RefreshCw,
  CircleDot,
  ListFilter,
  AlertTriangle,
  FolderX,
  ExternalLink,
} from "lucide-react";

const EMPTY_NODES: LensNode[] = [];

export const SpaceLensView: React.FC = () => {
  const { platform } = usePlatform();
  const [viewMode, setViewMode] = React.useState<"bubble" | "list">("bubble");
  const currentPath = useAppStore((state) => state.spaceLensTargetPath);
  const setCurrentPath = useAppStore((state) => state.setSpaceLensTargetPath);
  const [selectedNode, setSelectedNode] = React.useState<LensNode | null>(null);
  const [nodeToDelete, setNodeToDelete] = React.useState<LensNode | null>(null);
  const [deletingTargetLabel, setDeletingTargetLabel] = React.useState<
    string | undefined
  >(undefined);
  const [statusMessage, setStatusMessage] = React.useState<{
    text: string;
    variant: "danger" | "warn";
  } | null>(null);
  const [minSizeMb, setMinSizeMb] = React.useState<number>(50);

  const { data: hasFullDiskAccess = true, refetch: refetchFda } =
    useFullDiskAccessQuery(platform.capabilities.full_disk_access);
  const cleanMutation = useCleanMutation();
  const setLastReclaimed = useAppStore((state) => state.setLastReclaimed);

  const forceRefreshRef = React.useRef(false);

  const {
    data: folderData,
    isLoading: isFolderLoading,
    refetch: refetchFolder,
    isRefetching: isFolderRefetching,
    error: folderError,
    isError: isFolderError,
  } = useFolderLensQuery(currentPath, viewMode === "bubble", forceRefreshRef);

  const {
    data: largeFiles = [],
    isLoading: isListLoading,
    refetch: refetchList,
    isRefetching: isListRefetching,
  } = useLargeFilesQuery(undefined, minSizeMb, viewMode === "list");

  const isPermissionDenied = Boolean(
    folderData?.permission_denied ||
      (folderError &&
        String(folderError).toLowerCase().includes("permission")) ||
      (folderError &&
        String(folderError).toLowerCase().includes("operation not permitted"))
  );

  const hasFolderError = Boolean(
    isFolderError ||
      (folderData?.error_message && !folderData?.permission_denied)
  );

  const handleNavigate = (path: string) => {
    setCurrentPath(path);
    setSelectedNode(null);
  };

  const handleNavigateUp = () => {
    if (folderData?.parent_path) {
      setCurrentPath(folderData.parent_path);
      setSelectedNode(null);
    }
  };

  const handleDiveIn = (node: LensNode) => {
    if (node.is_dir) {
      setCurrentPath(node.path);
      setSelectedNode(null);
    }
  };

  const handleRescanFolder = () => {
    forceRefreshRef.current = true;
    refetchFolder();
    refetchFda();
  };

  const handleConfirmDeleteNode = async () => {
    if (!nodeToDelete) return;
    const target = nodeToDelete;
    setNodeToDelete(null);
    setDeletingTargetLabel(target.path);
    setStatusMessage(null);

    try {
      forceRefreshRef.current = true;
      const res = await cleanMutation.mutateAsync({
        paths: [target.path],
        useTrash: false,
      });
      setSelectedNode(null);
      if (res.reclaimed_bytes > 0) {
        setLastReclaimed(res.reclaimed_bytes);
      }
      if (res.failed_items.length > 0) {
        setStatusMessage({
          text: `Could not delete item: ${res.failed_items[0]}`,
          variant: "warn",
        });
      }
    } catch (e) {
      setStatusMessage({
        text: `Delete failed: ${String(e)}`,
        variant: "danger",
      });
    } finally {
      setDeletingTargetLabel(undefined);
    }
  };

  const handleDeleteSelectedLargeFiles = async (paths: string[]) => {
    setDeletingTargetLabel(`${paths.length} selected file(s)`);
    setStatusMessage(null);
    try {
      const res = await cleanMutation.mutateAsync({
        paths,
        useTrash: false,
      });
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
        text: `Delete large files failed: ${String(e)}`,
        variant: "danger",
      });
    } finally {
      setDeletingTargetLabel(undefined);
    }
  };

  return (
    <div className="h-full flex flex-col px-5 py-4 space-y-3.5 overflow-hidden relative">
      <TopProgressBar isLoading={isFolderRefetching || isListRefetching} />

      <OperationProgressModal
        isOpen={cleanMutation.isPending}
        title="Permanently Deleting"
        stage="Permanently removing selected item(s)…"
        indeterminate={true}
        subdetail={deletingTargetLabel}
      />

      <ViewHeader
        icon={PieChart}
        iconColor="text-[#30d158]"
        iconBg="bg-[#30d158]/12 border-[#30d158]/20"
        title="Space Lens"
        description={`Inspect folder weights visually or hunt down oversized files across your ${platform.device_noun}.`}
        actions={
          <div className="flex items-center gap-2">
            {/* macOS Segmented Mode Switcher */}
            <div className="inline-flex items-center p-[3px] rounded-[8px] bg-black/25 border border-white/[0.06]">
              <button
                type="button"
                onClick={() => setViewMode("bubble")}
                className={`px-2.5 py-1 rounded-[6px] text-[12px] font-medium transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                  viewMode === "bubble"
                    ? "bg-white/[0.14] text-white shadow-sm"
                    : "text-white/55 hover:text-white/85"
                }`}
              >
                <CircleDot className="h-3.5 w-3.5" />
                Map
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`px-2.5 py-1 rounded-[6px] text-[12px] font-medium transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                  viewMode === "list"
                    ? "bg-white/[0.14] text-white shadow-sm"
                    : "text-white/55 hover:text-white/85"
                }`}
              >
                <ListFilter className="h-3.5 w-3.5" />
                Large Files
              </button>
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                viewMode === "bubble" ? handleRescanFolder() : refetchList()
              }
              isLoading={
                viewMode === "bubble"
                  ? isFolderLoading || isFolderRefetching
                  : isListLoading || isListRefetching
              }
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Rescan
            </Button>
          </div>
        }
      />

      {statusMessage && (
        <ErrorBanner
          message={statusMessage.text}
          variant={statusMessage.variant}
          onDismiss={() => setStatusMessage(null)}
        />
      )}

      {/* VIEW MODE 1: Interactive Bubble Map */}
      {viewMode === "bubble" && (
        <div className="flex-1 flex flex-col min-h-0 min-w-0 space-y-3">
          <SpaceLensBreadcrumbs
            currentPath={folderData?.current_path || platform.root_path}
            parentPath={folderData?.parent_path}
            onNavigate={handleNavigate}
            onNavigateUp={handleNavigateUp}
            isLoading={isFolderLoading}
          />

          {platform.capabilities.full_disk_access &&
            !hasFullDiskAccess &&
            !isPermissionDenied && (
              <div className="flex items-center justify-between px-3.5 py-2 rounded-[9px] border border-[#0a84ff]/25 bg-[#0a84ff]/10 text-[#8ec8ff] flex-shrink-0 text-[12px]">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="h-4 w-4 text-[#0a84ff] flex-shrink-0" />
                  <span className="truncate">
                    Full Disk Access is recommended so macOS allows inspecting
                    protected system folders.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={openFullDiskAccessSettings}
                  className="text-white hover:text-[#64b5ff] font-medium ml-3 inline-flex items-center gap-1 cursor-pointer flex-shrink-0"
                >
                  <span>Open {platform.settings_app_name}</span>
                  <ExternalLink className="h-3 w-3" />
                </button>
              </div>
            )}

          <div className="flex-1 flex items-stretch gap-3.5 min-h-0 min-w-0 overflow-hidden">
            <div className="flex-1 min-w-0 h-full min-h-0 relative">
              {isFolderLoading || isFolderRefetching ? (
                <LoadingState
                  title="Computing Space Lens"
                  label={`Scanning storage in ${currentPath || "Home"}…`}
                  stages={[
                    `Traversing directory hierarchy for ${currentPath || "Home"}…`,
                    "Aggregating file sizes and subdirectory weights…",
                    "Computing layout coordinates…",
                    "Generating interactive storage map…",
                  ]}
                />
              ) : isPermissionDenied ? (
                <SpaceLensPermissionDenied
                  currentPath={folderData?.current_path || currentPath}
                  onRescan={handleRescanFolder}
                  onGoHome={() => handleNavigate("~")}
                />
              ) : hasFolderError ? (
                <div className="h-full w-full mac-card flex flex-col items-center justify-center text-center p-6 gap-2.5">
                  <div className="h-11 w-11 rounded-[12px] bg-[#ff453a]/12 border border-[#ff453a]/25 text-[#ff453a] flex items-center justify-center">
                    <FolderX className="h-5 w-5" />
                  </div>
                  <h3 className="text-[14px] font-semibold text-white/90">
                    Cannot Read Folder
                  </h3>
                  <p className="text-[12.5px] text-white/55 max-w-sm">
                    {folderData?.error_message ||
                      (folderError
                        ? String(folderError)
                        : "An unknown error occurred")}
                  </p>
                  <div className="flex items-center gap-2 mt-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleRescanFolder}
                    >
                      Retry
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleNavigate("~")}
                    >
                      Go to Home
                    </Button>
                  </div>
                </div>
              ) : (
                <SpaceLensBubbleMap
                  nodes={folderData?.children ?? EMPTY_NODES}
                  totalBytes={folderData?.total_bytes || 0}
                  currentPath={folderData?.current_path || platform.root_path}
                  selectedNodeId={selectedNode?.id || null}
                  onSelectNode={(node) => setSelectedNode(node)}
                  onDiveIn={handleDiveIn}
                />
              )}
            </div>

            <SpaceLensDetailSidebar
              selectedNode={selectedNode}
              totalBytes={folderData?.total_bytes || 0}
              itemCount={folderData?.children?.length || 0}
              currentName={folderData?.current_name || platform.root_label}
              currentPath={folderData?.current_path || platform.root_path}
              skippedCount={folderData?.skipped_count || 0}
              diskTotalBytes={folderData?.disk_total_bytes ?? undefined}
              diskUsedBytes={folderData?.disk_used_bytes ?? undefined}
              onDiveIn={handleDiveIn}
              onDeleteNode={(node) => setNodeToDelete(node)}
              isDeleting={cleanMutation.isPending}
            />
          </div>
        </div>
      )}

      {/* VIEW MODE 2: Large Files List */}
      {viewMode === "list" && (
        <SpaceLensLargeFilesList
          files={largeFiles}
          isLoading={isListLoading || isListRefetching}
          minSizeMb={minSizeMb}
          onMinSizeChange={setMinSizeMb}
          onDeleteSelected={handleDeleteSelectedLargeFiles}
          isDeleting={cleanMutation.isPending}
        />
      )}

      {/* Delete Confirmation Sheet */}
      {nodeToDelete && (
        <Modal
          isOpen={Boolean(nodeToDelete)}
          onClose={() => setNodeToDelete(null)}
          title={`Permanently Delete "${nodeToDelete.name}"`}
        >
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 p-3 rounded-[9px] border border-[#ff453a]/25 bg-[#ff453a]/10 text-[#ff8a80] text-[12.5px] leading-snug">
              <AlertTriangle className="h-4 w-4 text-[#ff453a] flex-shrink-0 mt-0.5" />
              <span>
                {nodeToDelete.is_dir
                  ? "This will permanently delete the selected folder and all of its contents. This action cannot be undone."
                  : "This will permanently delete the selected file. This action cannot be undone."}
              </span>
            </div>

            <div className="p-3 rounded-[9px] border border-white/[0.08] bg-black/25 space-y-1 text-[12px] text-white/80 break-all">
              <div className="font-mono text-[11.5px] text-white/65 select-text">
                {nodeToDelete.path}
              </div>
              <div className="text-white/90 font-medium tabular-nums pt-1">
                Size: {formatBytes(nodeToDelete.size_bytes)}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <Button
                variant="secondary"
                size="md"
                onClick={() => setNodeToDelete(null)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="md"
                onClick={handleConfirmDeleteNode}
              >
                Delete Permanently ({formatBytes(nodeToDelete.size_bytes)})
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
