import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { SMART_SCAN_QUERY_KEY, useSmartScanQuery, useCleanMutation } from "../api";
import { SmartScanRadar } from "./SmartScanRadar";
import { SmartScanResults } from "./SmartScanResults";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { useAppStore } from "@/stores/useAppStore";
import { useItemSelection } from "@/hooks/useItemSelection";
import { formatBytesParts } from "@/utils/formatters";
import { CleanItem, ScanSummary } from "@/types";

export const SmartScanView: React.FC = () => {
  const [statusMessage, setStatusMessage] = React.useState<{
    text: string;
    variant: "danger" | "warn";
  } | null>(null);

  const queryClient = useQueryClient();
  const {
    data: scanSummary,
    isFetching: isScanning,
    refetch: triggerSmartScan,
  } = useSmartScanQuery(false);
  const cleanMutation = useCleanMutation();
  const setLastReclaimed = useAppStore((state) => state.setLastReclaimed);

  const scanItems = React.useMemo(
    () => scanSummary?.items ?? [],
    [scanSummary]
  );

  const {
    selectedIds,
    selectedSet,
    toggleItem,
    toggleMany,
    selectAll,
    clearAll,
    selectedCount,
    totalSelectedBytes,
    setSelectedIds,
  } = useItemSelection<CleanItem>({
    items: scanItems,
    getItemId: (i) => i.id,
    getItemBytes: (i) => i.size_bytes,
  });

  const formattedSelectedSize = formatBytesParts(totalSelectedBytes);
  const scanCompleted = !isScanning && Boolean(scanSummary);

  const handleStartSmartScan = async () => {
    setStatusMessage(null);
    clearAll();

    try {
      const res = await triggerSmartScan();
      if (res.error) {
        setStatusMessage({
          text: `Smart scan failed: ${String(res.error)}`,
          variant: "danger",
        });
      } else if (res.data?.items) {
        // Only auto-select items verified as safe to delete (caches, logs, build temp);
        // review items like Old Installers, Xcode Archives, or Trash require explicit user opt-in.
        setSelectedIds(
          res.data.items.filter((i) => i.is_safe_to_delete).map((i) => i.id)
        );
      }
    } catch (e) {
      setStatusMessage({
        text: `Smart scan failed: ${String(e)}`,
        variant: "danger",
      });
    }
  };

  const handleCleanAll = async () => {
    if (!scanSummary || selectedCount === 0) return;
    setStatusMessage(null);

    const pathsToClean = scanSummary.items
      .filter((i) => selectedSet.has(i.id))
      .map((i) => i.path);

    if (pathsToClean.length === 0) return;

    try {
      const result = await cleanMutation.mutateAsync({
        paths: pathsToClean,
        useTrash: false,
      });

      if (result.reclaimed_bytes > 0) {
        setLastReclaimed(result.reclaimed_bytes);
      }

      if (result.failed_items.length > 0) {
        setStatusMessage({
          text: `Completed with ${result.failed_items.length} skipped item(s): ${result.failed_items[0]}`,
          variant: "warn",
        });
      }

      // Immediately prune successfully cleaned paths from the disabled smart-scan query cache
      const cleanedPathSet = new Set(pathsToClean);
      const failedPrefixList = result.failed_items;
      queryClient.setQueryData<ScanSummary>(SMART_SCAN_QUERY_KEY, (prev) => {
        if (!prev) return prev;
        const remaining = prev.items.filter((item) => {
          if (!cleanedPathSet.has(item.path)) return true;
          return failedPrefixList.some((msg) => msg.startsWith(`${item.path}:`));
        });
        const categories: ScanSummary["categories"] = {};
        for (const item of remaining) {
          const existing = categories[item.category];
          if (existing) {
            existing.items.push(item);
            existing.count += 1;
            existing.total_bytes += item.size_bytes;
          } else {
            categories[item.category] = {
              category: item.category,
              total_bytes: item.size_bytes,
              count: 1,
              items: [item],
            };
          }
        }
        return {
          total_items: remaining.length,
          total_bytes: remaining.reduce((sum, it) => sum + it.size_bytes, 0),
          categories,
          items: remaining,
        };
      });

      clearAll();
    } catch (e) {
      setStatusMessage({
        text: `Cleanup failed: ${String(e)}`,
        variant: "danger",
      });
    }
  };

  return (
    <div className="h-full overflow-y-auto px-6 py-5 pb-10 space-y-5 mac-scroll">
      {statusMessage && (
        <div className="max-w-3xl mx-auto">
          <ErrorBanner
            message={statusMessage.text}
            variant={statusMessage.variant}
            onDismiss={() => setStatusMessage(null)}
          />
        </div>
      )}

      <SmartScanRadar
        isScanning={isScanning}
        onStartScan={handleStartSmartScan}
        onCleanAll={handleCleanAll}
        scanCompleted={scanCompleted}
        selectedCount={selectedCount}
        totalFoundCount={scanSummary?.total_items ?? 0}
        formattedSize={formattedSelectedSize}
        isCleaning={cleanMutation.isPending}
      />

      {scanCompleted && scanSummary && (
        <SmartScanResults
          summary={scanSummary}
          selectedIds={selectedIds}
          onToggleItem={toggleItem}
          onToggleMany={toggleMany}
          onSelectAll={selectAll}
          onClearAll={clearAll}
        />
      )}
    </div>
  );
};
