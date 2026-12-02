export interface LargeFileItem {
  id: string;
  name: string;
  path: string;
  size_bytes: number;
  extension: string;
  last_modified: number;
  file_type:
    | "video"
    | "archive"
    | "document"
    | "disk_image"
    | "audio"
    | "code"
    | "other";
}

export interface StorageBucket {
  id: string;
  name: string;
  path: string;
  size_bytes: number;
  category:
    | "apps"
    | "projects"
    | "library"
    | "downloads"
    | "media"
    | "dev_hidden"
    | "other";
  is_dir: boolean;
}

export interface StorageOverview {
  total_scanned_bytes: number;
  disk_total_bytes: number;
  disk_used_bytes: number;
  disk_available_bytes: number;
  buckets: StorageBucket[];
}

export interface LensNode {
  id: string;
  name: string;
  path: string;
  is_dir: boolean;
  size_bytes: number;
  item_count?: number;
  extension?: string;
  file_type:
    | "folder"
    | "video"
    | "archive"
    | "document"
    | "disk_image"
    | "audio"
    | "code"
    | "other";
  last_modified: number;
  is_protected?: boolean;
}

export interface LensFolderResponse {
  current_path: string;
  current_name: string;
  parent_path?: string | null;
  total_bytes: number;
  children: LensNode[];
  permission_denied?: boolean;
  error_message?: string | null;
  skipped_count?: number;
  disk_total_bytes?: number | null;
  disk_used_bytes?: number | null;
}

export interface DuplicateFile {
  id: string;
  name: string;
  path: string;
  size_bytes: number;
  last_modified: number;
  extension: string;
  file_type: string;
}

export interface DuplicateGroup {
  hash: string;
  size_bytes: number;
  wasted_bytes: number;
  files: DuplicateFile[];
}

export interface DuplicateScanSummary {
  total_groups: number;
  total_duplicate_files: number;
  total_wasted_bytes: number;
  groups: DuplicateGroup[];
}
