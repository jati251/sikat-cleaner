use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LargeFileItem {
    pub id: String,
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub extension: String,
    pub last_modified: i64,
    pub file_type: String, // "video" | "archive" | "document" | "disk_image" | "audio" | "code" | "other"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StorageBucket {
    pub id: String,
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub category: String, // "apps" | "projects" | "library" | "downloads" | "media" | "dev_hidden" | "other"
    pub is_dir: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StorageOverview {
    pub total_scanned_bytes: u64,
    pub disk_total_bytes: u64,
    pub disk_used_bytes: u64,
    pub disk_available_bytes: u64,
    pub buckets: Vec<StorageBucket>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LensNode {
    pub id: String,
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub item_count: Option<usize>,
    pub extension: Option<String>,
    pub file_type: String,
    pub last_modified: i64,
    pub is_protected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LensFolderResponse {
    pub current_path: String,
    pub current_name: String,
    pub parent_path: Option<String>,
    pub total_bytes: u64,
    pub children: Vec<LensNode>,
    pub permission_denied: bool,
    pub error_message: Option<String>,
    pub skipped_count: usize,
    pub disk_total_bytes: Option<u64>,
    pub disk_used_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DuplicateFile {
    pub id: String,
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub last_modified: i64,
    pub extension: String,
    pub file_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DuplicateGroup {
    pub hash: String,
    pub size_bytes: u64,
    pub wasted_bytes: u64,
    pub files: Vec<DuplicateFile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DuplicateScanSummary {
    pub total_groups: usize,
    pub total_duplicate_files: usize,
    pub total_wasted_bytes: u64,
    pub groups: Vec<DuplicateGroup>,
}
