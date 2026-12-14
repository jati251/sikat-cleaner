import React from "react";
import { useSystemJunkQuery } from "../api";
import { useCleanMutation } from "@/features/smart-scan/api";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatform } from "@/context/PlatformContext";
import { useItemSelection } from "@/hooks/useItemSelection";
import { ViewHeader } from "@/components/ui/ViewHeader";
import { CategoryTabs } from "@/components/ui/CategoryTabs";
import { CleanItemList } from "@/components/ui/CleanItemList";
import { LoadingState } from "@/components/ui/LoadingState";
import { TopProgressBar } from "@/components/ui/TopProgressBar";
import { OperationProgressModal } from "@/components/ui/OperationProgressModal";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { Button } from "@/components/ui/Button";
import { buildCategoryTabs, formatBytes } from "@/utils/formatters";
import { HardDrive, RefreshCw, Trash2 } from "lucide-react";
import { CleanItem } from "@/types";

export const SystemJunkView: React.FC = () => {
  const { platform, isWindows } = usePlatform();
  const {
    data: summary,
    isLoading,
    refetch,
    isRefetching,
  } = useSystemJunkQuery();
  const cleanMutation = useCleanMutation();
  const setLastReclaimed = useAppStore((state) => state.setLastReclaimed);

  const [activeCategory, setActiveCategory] = React.useState<string>("all");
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

  const handleCleanSelected = async () => {
    const selectedPaths = filteredItems
      .filter((i) => selectedSet.has(i.id))
      .map((i) => i.path);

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
          text: `Cleaned with ${res.failed_items.length} skipped item(s): ${res.failed_items[0]}`,
          variant: "warn",
        });
      }
    } catch (e) {
      setStatusMessage({
        text: `Cleanup error: ${String(e)}`,
        variant: "danger",
      });
    }
  };

  return (
    <div className="h-full flex flex-col px-5 py-4 space-y-3.5 overflow-hidden relative">
      <TopProgressBar isLoading={isRefetching} />

      <OperationProgressModal
        isOpen={cleanMutation.isPending}
        title="Cleaning System Junk"
        stage="Permanently deleting application caches and temporary log archives…"
        indeterminate={true}
        subdetail={`${selectedCount} items (${formatBytes(totalSelectedBytes)})`}
      />

      <ViewHeader
        icon={HardDrive}
        iconColor="text-[#5ac8fa]"
        iconBg="bg-[#5ac8fa]/12 border-[#5ac8fa]/20"
        title="System Junk"
        description={`Remove redundant user caches, diagnostic logs, and items in ${platform.trash_name}.`}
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
              variant="primary"
              size="sm"
              onClick={handleCleanSelected}
              disabled={selectedCount === 0 || cleanMutation.isPending}
              isLoading={cleanMutation.isPending}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clean ({formatBytes(totalSelectedBytes)})
            </Button>
          </>
        }
      />

      {statusMessage && (
        <ErrorBanner
          message={statusMessage.text}
          variant={statusMessage.variant}
          onDismiss={() => setStatusMessage(null)}
        />
      )}

      <div className="flex items-center justify-between flex-shrink-0">
        <CategoryTabs
          tabs={categories}
          activeTab={effectiveCategory}
          onChange={setActiveCategory}
        />
      </div>

      <div className="flex-1 overflow-y-auto mac-scroll pb-2">
        {isLoading && !summary ? (
          <LoadingState
            title="Scanning System Junk"
            label={
              isWindows
                ? "Inspecting %TEMP%, Windows Update caches, shaders, and logs…"
                : "Inspecting ~/Library/Caches and system logs…"
            }
            stages={
              isWindows
                ? [
                    "Reading %LOCALAPPDATA%\\Temp and C:\\Windows\\Temp…",
                    "Analyzing Chrome, Edge, Brave & Firefox caches…",
                    "Checking DirectX & GPU shader caches…",
                    "Scanning Windows Update & Error Reporting caches…",
                    "Calculating size of items in Recycle Bin…",
                  ]
                : [
                    "Reading ~/Library/Caches directory…",
                    "Analyzing browser and WebKit cache stores…",
                    "Scanning diagnostic logs and crash reports…",
                    "Calculating size of items in macOS Trash…",
                    "Finalizing junk inventory…",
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
            emptyTitle="System is Clean"
            emptyDescription="No junk files found in this category."
          />
        )}
      </div>
    </div>
  );
};
