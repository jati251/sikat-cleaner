import React from "react";
import { usePrivacyTracesQuery } from "../api";
import { useCleanMutation } from "@/features/smart-scan/api";
import { useAppStore } from "@/stores/useAppStore";
import { useItemSelection } from "@/hooks/useItemSelection";
import { ViewHeader } from "@/components/ui/ViewHeader";
import { CategoryTabs } from "@/components/ui/CategoryTabs";
import { CleanItemList } from "@/components/ui/CleanItemList";
import { LoadingState } from "@/components/ui/LoadingState";
import { TopProgressBar } from "@/components/ui/TopProgressBar";
import { OperationProgressModal } from "@/components/ui/OperationProgressModal";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { buildCategoryTabs, formatBytes } from "@/utils/formatters";
import { usePlatform } from "@/context/PlatformContext";
import { Shield, RefreshCw, Trash2, AlertTriangle } from "lucide-react";
import { CleanItem } from "@/types";

export const PrivacyView: React.FC = () => {
  const { platform, isWindows } = usePlatform();
  const { data: summary, isLoading, refetch, isRefetching } = usePrivacyTracesQuery();
  const cleanMutation = useCleanMutation();
  const setLastReclaimed = useAppStore((state) => state.setLastReclaimed);

  const [activeCategory, setActiveCategory] = React.useState<string>("all");
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<{
    text: string;
    variant: "danger" | "warn";
  } | null>(null);

  const items = React.useMemo(() => summary?.items ?? [], [summary]);
  const categories = React.useMemo(() => buildCategoryTabs(items), [items]);
  const effectiveCategory =
    activeCategory === "all" || categories.some((c) => c.id === activeCategory)
      ? activeCategory
      : "all";

  const filteredItems = React.useMemo(() => {
    if (effectiveCategory === "all") return items;
    return items.filter((i) => i.category === effectiveCategory);
  }, [items, effectiveCategory]);

  const filteredTotalBytes = React.useMemo(
    () => filteredItems.reduce((acc, i) => acc + i.size_bytes, 0),
    [filteredItems]
  );

  const {
    selectedIds,
    selectedSet,
    toggleItem,
    selectAll,
    clearAll,
    selectedCount,
    totalSelectedBytes,
  } = useItemSelection<CleanItem>({
    items: filteredItems,
    getItemId: (i) => i.id,
    getItemBytes: (i) => i.size_bytes,
  });

  const handleConfirmClean = async () => {
    const selectedPaths = filteredItems
      .filter((i) => selectedSet.has(i.id))
      .map((i) => i.path);
    setConfirmOpen(false);
    if (selectedPaths.length === 0) return;
    setStatusMessage(null);

    try {
      const res = await cleanMutation.mutateAsync({
        paths: selectedPaths,
        useTrash: false,
      });
      clearAll();
      if (res.reclaimed_bytes > 0) {
        setLastReclaimed(res.reclaimed_bytes);
      }
      if (res.failed_items.length > 0) {
        setStatusMessage({
          text: `Skipped ${res.failed_items.length} item(s) — ensure browsers are closed: ${res.failed_items[0]}`,
          variant: "warn",
        });
      }
    } catch (e) {
      setStatusMessage({
        text: `Privacy cleanup error: ${String(e)}`,
        variant: "danger",
      });
    }
  };

  return (
    <div className="h-full flex flex-col px-5 py-4 space-y-3.5 overflow-hidden relative">
      <TopProgressBar isLoading={isRefetching} />

      <OperationProgressModal
        isOpen={cleanMutation.isPending}
        title="Clearing Privacy Traces"
        stage="Permanently deleting selected browser histories, cookies, and activity lists…"
        indeterminate={true}
        subdetail={`${selectedCount} traces (${formatBytes(totalSelectedBytes)})`}
      />

      <ViewHeader
        icon={Shield}
        iconColor="text-[#30d158]"
        iconBg="bg-[#30d158]/12 border-[#30d158]/20"
        title="Privacy & Browser Guard"
        description={`Inspect and clear browser history, cookies, visited links, and ${platform.os_label} recent activity traces.`}
        actions={
          <>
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
              Clear ({formatBytes(totalSelectedBytes)})
            </Button>
          </>
        }
      />

      <div className="flex items-center gap-2 px-3 py-2 rounded-[9px] bg-[#ff9f0a]/10 border border-[#ff9f0a]/25 text-[#ffb340] text-[12px] flex-shrink-0">
        <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
        <span>
          {isWindows
            ? "Quit open browsers (Chrome, Edge, Brave, Firefox) before clearing history or cookies so databases are not locked."
            : "Quit open browsers (Chrome, Safari, Arc, Brave, Firefox) before clearing history or cookies so databases are not locked."}
        </span>
      </div>

      {statusMessage && (
        <ErrorBanner
          message={statusMessage.text}
          variant={statusMessage.variant}
          onDismiss={() => setStatusMessage(null)}
        />
      )}

      <CategoryTabs
        tabs={categories}
        activeTab={effectiveCategory}
        onChange={setActiveCategory}
      />

      <div className="flex-1 overflow-y-auto pr-1">
        {isLoading && !summary ? (
          <LoadingState
            title="Scanning Privacy Traces"
            label={`Inspecting browser profiles and ${platform.os_label} recent activity lists…`}
            stages={
              isWindows
                ? [
                    "Scanning Chrome, Edge & Brave profiles…",
                    "Inspecting Firefox profile databases…",
                    "Checking Windows Recent files & Jump Lists…",
                  ]
                : [
                    "Scanning Chrome, Arc, Brave & Edge profiles…",
                    "Checking Safari history & local storage…",
                    "Inspecting Firefox profile databases…",
                    "Checking macOS shared recent file lists…",
                  ]
            }
          />
        ) : (
          <CleanItemList
            items={filteredItems}
            selectedIds={selectedIds}
            onToggleItem={toggleItem}
            onSelectAll={selectAll}
            onClearAll={clearAll}
            totalBytes={filteredTotalBytes}
            badgeVariant="emerald"
            emptyTitle="Privacy Clean"
            emptyDescription="No browser history or activity traces detected in this category."
          />
        )}
      </div>

      <Modal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={`Clear ${selectedCount} Privacy Trace(s)`}
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 p-3 rounded-[9px] bg-[#ff9f0a]/10 border border-[#ff9f0a]/25 text-[#ffb340] text-[12.5px]">
            <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
            <span>
              Clearing cookies will sign you out of websites. Selected files ({formatBytes(totalSelectedBytes)}) will be permanently deleted and cannot be recovered.
            </span>
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={handleConfirmClean}>
              <Trash2 className="h-3.5 w-3.5" />
              Confirm Clear
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
