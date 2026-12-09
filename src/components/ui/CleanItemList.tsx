import React from "react";
import { Checkbox } from "./Checkbox";
import { CleanItemRow } from "./CleanItemRow";
import { EmptyState } from "./EmptyState";
import { formatBytes } from "@/utils/formatters";
import { CleanItem } from "@/types";
import { ArrowUpDown } from "lucide-react";

export type CleanSortOption =
  | "size_desc"
  | "size_asc"
  | "name_asc"
  | "name_desc";

export interface CleanItemListProps {
  items: CleanItem[];
  selectedIds: string[];
  onToggleItem: (id: string) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  badgeVariant?: "neutral" | "cyan" | "purple" | "emerald" | "amber" | "rose";
  totalBytes?: number;
}

export const CleanItemList: React.FC<CleanItemListProps> = ({
  items,
  selectedIds,
  onToggleItem,
  onSelectAll,
  onClearAll,
  emptyTitle = "All Clean",
  emptyDescription = "No junk artifacts found in this category.",
  badgeVariant = "cyan",
  totalBytes,
}) => {
  const [sortBy, setSortBy] = React.useState<CleanSortOption>("size_desc");
  const selectAllId = React.useId();

  const selectedSet = React.useMemo(() => new Set(selectedIds), [selectedIds]);

  const sortedItems = React.useMemo(() => {
    return [...items].sort((a, b) => {
      switch (sortBy) {
        case "size_desc":
          return b.size_bytes - a.size_bytes;
        case "size_asc":
          return a.size_bytes - b.size_bytes;
        case "name_asc":
          return a.title.localeCompare(b.title);
        case "name_desc":
          return b.title.localeCompare(a.title);
        default:
          return 0;
      }
    });
  }, [items, sortBy]);

  const visibleSelectedCount = React.useMemo(
    () =>
      items.reduce((acc, item) => acc + (selectedSet.has(item.id) ? 1 : 0), 0),
    [items, selectedSet]
  );

  const isAllSelected =
    items.length > 0 && visibleSelectedCount === items.length;
  const isSomeSelected = visibleSelectedCount > 0 && !isAllSelected;

  if (items.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="mac-group">
      {/* Table Header / Selection & Sort Bar */}
      <div className="flex items-center justify-between px-3.5 py-2 text-[12px] text-white/60 bg-white/[0.025] border-b border-white/[0.07] gap-3">
        <div className="flex items-center gap-2.5">
          <Checkbox
            checked={isAllSelected}
            indeterminate={isSomeSelected}
            onChange={(checked) => (checked ? onSelectAll() : onClearAll())}
            id={selectAllId}
          />
          <label
            htmlFor={selectAllId}
            className="cursor-pointer select-none font-medium text-white/75 tabular-nums"
          >
            Select All{" "}
            <span className="text-white/40 font-normal">
              ({visibleSelectedCount} of {items.length})
            </span>
          </label>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 bg-white/[0.05] border border-white/[0.08] rounded-[6px] px-2 py-0.5">
            <ArrowUpDown className="h-3 w-3 text-white/45" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as CleanSortOption)}
              aria-label="Sort items"
              className="bg-transparent text-white/80 text-[11.5px] focus:outline-none cursor-pointer"
            >
              <option value="size_desc" className="bg-[#131b2c] text-slate-100">
                Size: Largest
              </option>
              <option value="size_asc" className="bg-[#131b2c] text-slate-100">
                Size: Smallest
              </option>
              <option value="name_asc" className="bg-[#131b2c] text-slate-100">
                Name: A–Z
              </option>
              <option value="name_desc" className="bg-[#131b2c] text-slate-100">
                Name: Z–A
              </option>
            </select>
          </div>

          {typeof totalBytes === "number" && (
            <span className="text-[12px] font-semibold text-white/85 tabular-nums">
              {formatBytes(totalBytes)}
            </span>
          )}
        </div>
      </div>

      {/* Grouped Item Rows */}
      <div className="divide-y divide-white/[0.06]">
        {sortedItems.map((item, idx) => (
          <CleanItemRow
            key={item.id}
            item={item}
            isSelected={selectedSet.has(item.id)}
            onToggle={onToggleItem}
            badgeVariant={badgeVariant}
            deferRender={idx >= 12}
          />
        ))}
      </div>
    </div>
  );
};
