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
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
}

/**
 * Reusable selection hook for multi-select checklists with O(1) Set lookups,
 * automatic pruning of stale IDs when `items` changes, and byte sum calculations.
 */
export function useItemSelection<T>({
  items,
  getItemId,
  getItemBytes,
}: UseItemSelectionOptions<T>): UseItemSelectionReturn {
  const [rawSelectedIds, setSelectedIds] = React.useState<string[]>([]);
  const getItemIdRef = React.useRef(getItemId);
  const getItemBytesRef = React.useRef(getItemBytes);
  getItemIdRef.current = getItemId;
  getItemBytesRef.current = getItemBytes;

  // Derive valid selection intersected with current `items` so stale/deleted IDs never leak
  const { selectedIds, selectedSet, totalSelectedBytes } = React.useMemo(() => {
    const rawSet = new Set(rawSelectedIds);
    const validIds: string[] = [];
    const validSet = new Set<string>();
    let bytes = 0;
    const readId = getItemIdRef.current;
    const readBytes = getItemBytesRef.current;

    for (const item of items) {
      const id = readId(item);
      if (rawSet.has(id)) {
        validIds.push(id);
        validSet.add(id);
        if (readBytes) {
          bytes += readBytes(item);
        }
      }
    }

    return {
      selectedIds: validIds,
      selectedSet: validSet,
      totalSelectedBytes: bytes,
    };
  }, [items, rawSelectedIds]);

  const toggleItem = React.useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }, []);

  const toggleMany = React.useCallback((ids: string[], select: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (select) {
          next.add(id);
        } else {
          next.delete(id);
        }
      }
      return Array.from(next);
    });
  }, []);

  const selectAll = React.useCallback(() => {
    const readId = getItemIdRef.current;
    setSelectedIds(items.map((item) => readId(item)));
  }, [items]);

  const clearAll = React.useCallback(() => {
    setSelectedIds([]);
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
