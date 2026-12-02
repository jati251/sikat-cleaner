export interface CleanItem {
  id: string;
  title: string;
  category: string;
  path: string;
  size_bytes: number;
  is_safe_to_delete: boolean;
  description: string;
  icon?: string;
  selected?: boolean;
}

export interface CategorySummary {
  category: string;
  total_bytes: number;
  count: number;
  items: CleanItem[];
}

export interface ScanSummary {
  total_items: number;
  total_bytes: number;
  categories: Record<string, CategorySummary>;
  items: CleanItem[];
}

export interface CleanResult {
  success: boolean;
  reclaimed_bytes: number;
  deleted_count: number;
  failed_items: string[];
}
