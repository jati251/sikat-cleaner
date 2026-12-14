import React from "react";

export interface UseItemSelectionOptions<T> {
  items: T[];
  getItemId: (item: T) => string;
  getItemBytes?: (item: T) => number;
}

export interface UseItemSelectionReturn {
  selectedIds: string[];
  selectedSet: Set<string>;
  toggleItem: (id: string) => void;
  toggleMany: (ids: string[], select: boolean) => void;
  selectAll: () => void;
  clearAll: () => void;
  isSelected: (id: string) => boolean;
  isAllSelected: boolean;
  selectedCount: number;
  totalSelectedBytes: number;
  setSelectedIds: (next: React.SetStateAction<string[]>) => void;
}

/**
 * Reusable selection hook for multi-select checklists with O(1) Set state,
 * automatic pruning of stale IDs when `items` changes, and byte sum calculations.
 */
export function useItemSelection<T>({
  items,
  getItemId,
  getItemBytes,
}: UseItemSelectionOptions<T>): UseItemSelectionReturn {
  const [rawSelectedSet, setRawSelectedSet] = React.useState<Set<string>>(() => new Set());

  // Derive valid selection intersected with current `items` so stale/deleted IDs never leak
  const { selectedIds, selectedSet, totalSelectedBytes } = React.useMemo(() => {
    const validIds: string[] = [];
    const validSet = new Set<string>();
    let bytes = 0;

    for (const item of items) {
      const id = getItemId(item);
      if (rawSelectedSet.has(id)) {
        validIds.push(id);
        validSet.add(id);
        if (getItemBytes) {
          bytes += getItemBytes(item);
        }
      }
    }

    return {
      selectedIds: validIds,
      selectedSet: validSet,
      totalSelectedBytes: bytes,
    };
  }, [items, rawSelectedSet, getItemId, getItemBytes]);

  const setSelectedIds = React.useCallback((next: React.SetStateAction<string[]>) => {
    setRawSelectedSet((prev) => {
      const nextArr = typeof next === "function" ? next(Array.from(prev)) : next;
      return new Set(nextArr);
    });
  }, []);

  const toggleItem = React.useCallback((id: string) => {
    setRawSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const toggleMany = React.useCallback((ids: string[], select: boolean) => {
    setRawSelectedSet((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (select) {
          next.add(id);
        } else {
          next.delete(id);
        }
      }
      return next;
    });
  }, []);

  const selectAll = React.useCallback(() => {
    setRawSelectedSet(new Set(items.map(getItemId)));
  }, [items, getItemId]);

  const clearAll = React.useCallback(() => {
    setRawSelectedSet(new Set());
  }, []);

  const isSelected = React.useCallback(
    (id: string) => selectedSet.has(id),
    [selectedSet]
  );

  const isAllSelected = items.length > 0 && selectedIds.length === items.length;

  return {
    selectedIds,
    selectedSet,
    toggleItem,
    toggleMany,
    selectAll,
    clearAll,
    isSelected,
    isAllSelected,
    selectedCount: selectedIds.length,
    totalSelectedBytes,
    setSelectedIds,
  };
}
