import type { CleanItem } from "@/types";
import type { TabOption } from "@/components/ui/CategoryTabs";

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB", "PB"] as const;

/**
 * Splits byte formatting into value and unit using macOS standard decimal (SI base-1000)
 * units so displayed sizes match macOS Finder, Disk Utility, and System Settings.
 * Safely guards against 0, negative, NaN, Infinity, and sub-byte values.
 */
export function formatBytesParts(
  bytes: number,
  decimals: number = 1
): { value: string; unit: string } {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return { value: "0", unit: "B" };
  }

  const k = 1000;
  const dm = Math.max(0, decimals);
  const rawIndex = bytes < 1 ? 0 : Math.floor(Math.log(bytes) / Math.log(k));
  const i = Math.max(0, Math.min(BYTE_UNITS.length - 1, rawIndex));

  return {
    value: parseFloat((bytes / Math.pow(k, i)).toFixed(dm)).toString(),
    unit: BYTE_UNITS[i],
  };
}

/**
 * Formats a byte size into human-readable string (KB, MB, GB, etc.)
 */
export function formatBytes(bytes: number, decimals: number = 1): string {
  const { value, unit } = formatBytesParts(bytes, decimals);
  return `${value} ${unit}`;
}

/**
 * Format timestamp in seconds to human relative date
 */
export function formatTimestamp(timestampSec: number): string {
  if (!timestampSec || !Number.isFinite(timestampSec)) return "Unknown date";
  const date = new Date(timestampSec * 1000);
  const now = new Date();
  const diffDays = Math.floor(
    (now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 30) return `${diffDays} days ago`;
  if (diffDays < 365) return `${Math.floor(diffDays / 30)} months ago`;
  return `${(diffDays / 365).toFixed(1)} years ago`;
}

/**
 * Builds category tab options with item counts from a list of CleanItems.
 */
export function buildCategoryTabs(items: CleanItem[]): TabOption[] {
  const counts: Record<string, number> = {};
  for (const item of items) {
    counts[item.category] = (counts[item.category] || 0) + 1;
  }

  const tabs: TabOption[] = [{ id: "all", label: "ALL", count: items.length }];
  for (const [cat, count] of Object.entries(counts)) {
    tabs.push({ id: cat, label: cat.toUpperCase(), count });
  }
  return tabs;
}
