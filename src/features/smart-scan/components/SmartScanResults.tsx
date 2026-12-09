import React from "react";
import { Checkbox } from "@/components/ui/Checkbox";
import { Badge } from "@/components/ui/Badge";
import { CleanItemRow } from "@/components/ui/CleanItemRow";
import { formatBytes } from "@/utils/formatters";
import { ScanSummary, CleanItem } from "@/types";
import {
  HardDrive,
  Terminal,
  Trash2,
  ShieldCheck,
  ChevronRight,
} from "lucide-react";

interface SmartScanResultsProps {
  summary: ScanSummary;
  selectedIds: string[];
  onToggleItem: (id: string) => void;
  onToggleMany: (ids: string[], select: boolean) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
}

const COLLAPSED_BY_DEFAULT = new Set([
  "App State & Temp",
  "Old Installers",
  "Trash Bins",
  "Recycle Bin",
  "System Logs",
  "System & Crash Logs",
  "Windows Update & Delivery",
]);

export const SmartScanResults: React.FC<SmartScanResultsProps> = ({
  summary,
  selectedIds,
  onToggleItem,
  onToggleMany,
  onSelectAll,
  onClearAll,
}) => {
  const [expandedOverrides, setExpandedOverrides] = React.useState<
    Record<string, boolean>
  >({});
  const selectAllId = React.useId();

  const selectedSet = React.useMemo(() => new Set(selectedIds), [selectedIds]);

  const isCategoryExpanded = (cat: string) =>
    cat in expandedOverrides
      ? expandedOverrides[cat]
      : !COLLAPSED_BY_DEFAULT.has(cat);

  const toggleCategory = (cat: string) => {
    setExpandedOverrides((prev) => {
      const currentlyExpanded =
        cat in prev ? prev[cat] : !COLLAPSED_BY_DEFAULT.has(cat);
      return {
        ...prev,
        [cat]: !currentlyExpanded,
      };
    });
  };

  const isAllSelected =
    summary.items.length > 0 &&
    summary.items.every((i) => selectedSet.has(i.id));

  const isSomeSelected =
    summary.items.length > 0 &&
    !isAllSelected &&
    summary.items.some((i) => selectedSet.has(i.id));

  const getCategoryIcon = (category: string) => {
    if (
      category.includes("Xcode") ||
      category.includes("Package") ||
      category.includes("Developer") ||
      category.includes("IDE") ||
      category.includes("AI") ||
      category.includes("SDK") ||
      category.includes("Containers")
    ) {
      return <Terminal className="h-4 w-4 text-[#bf5af2]" />;
    }
    if (category.includes("Trash") || category.includes("Recycle")) {
      return <Trash2 className="h-4 w-4 text-[#ff453a]" />;
    }
    return <HardDrive className="h-4 w-4 text-[#5ac8fa]" />;
  };

  return (
    <div className="w-full max-w-3xl mx-auto space-y-3">
      {/* Selection Control Header */}
      <div className="flex items-center justify-between px-1 text-[12px] text-white/65">
        <div className="flex items-center gap-2.5">
          <Checkbox
            checked={isAllSelected}
            indeterminate={isSomeSelected}
            onChange={(checked) => (checked ? onSelectAll() : onClearAll())}
            id={selectAllId}
          />
          <label
            htmlFor={selectAllId}
            className="cursor-pointer select-none font-medium text-white/80 tabular-nums"
          >
            Select All{" "}
            <span className="text-white/40 font-normal">
              ({selectedIds.length} of {summary.total_items} items)
            </span>
          </label>
        </div>

        <Badge variant="emerald">
          <ShieldCheck className="h-3 w-3" />
          Safe to Clean
        </Badge>
      </div>

      {/* Disclosure Groups */}
      <div className="space-y-2">
        {Object.entries(summary.categories).map(([catName, catData]) => {
          const isExpanded = isCategoryExpanded(catName);
          const catItemIds = catData.items.map((i) => i.id);
          const allCatSelected =
            catItemIds.length > 0 &&
            catItemIds.every((id) => selectedSet.has(id));
          const someCatSelected =
            catItemIds.length > 0 &&
            !allCatSelected &&
            catItemIds.some((id) => selectedSet.has(id));

          return (
            <div key={catName} className="mac-group">
              {/* Category Header */}
              <div
                onClick={() => toggleCategory(catName)}
                className="flex items-center justify-between px-3.5 py-2.5 cursor-pointer hover:bg-white/[0.04] select-none transition-colors gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <ChevronRight
                    className={`h-3.5 w-3.5 text-white/40 transition-transform flex-shrink-0 ${
                      isExpanded ? "rotate-90" : ""
                    }`}
                  />
                  <Checkbox
                    checked={allCatSelected}
                    indeterminate={someCatSelected}
                    onChange={(checked) => onToggleMany(catItemIds, checked)}
                  />
                  <div className="h-7 w-7 rounded-[7px] bg-white/[0.05] border border-white/[0.07] flex items-center justify-center flex-shrink-0">
                    {getCategoryIcon(catName)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="text-[13px] font-medium text-white/92 truncate leading-tight">
                        {catName}
                      </h4>
                      {catData.items.some((i) => !i.is_safe_to_delete) && (
                        <Badge variant="amber">Review</Badge>
                      )}
                    </div>
                    <span className="text-[11.5px] text-white/45 tabular-nums">
                      {catData.count} {catData.count === 1 ? "item" : "items"}
                    </span>
                  </div>
                </div>

                <span className="text-[13px] font-semibold text-white/90 tabular-nums flex-shrink-0">
                  {formatBytes(catData.total_bytes)}
                </span>
              </div>

              {/* Nested Items */}
              {isExpanded && (
                <div className="divide-y divide-white/[0.06] border-t border-white/[0.07] bg-black/15">
                  {catData.items.map((item: CleanItem, idx: number) => (
                    <CleanItemRow
                      key={item.id}
                      item={item}
                      isSelected={selectedSet.has(item.id)}
                      onToggle={onToggleItem}
                      showCategoryBadge={false}
                      deferRender={idx >= 12}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
