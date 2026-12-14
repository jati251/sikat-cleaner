use crate::core::fs_utils::{
    categorize_extension, expand_path, fast_dir_bytes, is_safe_to_delete, is_symlink_or_reparse,
};
use crate::core::system_monitor::get_disk_stats;
use crate::models::{LargeFileItem, StorageBucket, StorageOverview};
use crate::platform;
use rayon::prelude::*;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use walkdir::WalkDir;

fn make_large_file_item(path: &Path, meta: &fs::Metadata) -> Option<LargeFileItem> {
    let path_str = path.to_string_lossy().to_string();
    if !is_safe_to_delete(&path_str) {
        return None;
    }

    let name = path
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .to_string();
    let ext = path
        .extension()
        .unwrap_or_default()
        .to_string_lossy()
        .to_lowercase();
    let modified = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let file_type = categorize_extension(&ext);

    Some(LargeFileItem {
        id: format!("large-{}", path_str),
        name,
        path: path_str,
        size_bytes: meta.len(),
        extension: ext,
        last_modified: modified,
        file_type,
    })
}

/// Scan for large files with flexible scope:
/// - `target_dir`: explicit custom path
/// - `scope`: `"home"` (all visible user folders), `"downloads"`, or `"user_folders"`
pub fn scan_large_files(
    target_dir: Option<String>,
    min_size_mb: Option<u64>,
    scope: Option<String>,
) -> Vec<LargeFileItem> {
    let min_bytes = min_size_mb.unwrap_or(50).saturating_mul(1024 * 1024);
    let scope_str = scope.as_deref().unwrap_or("home");

    let base_paths: Vec<PathBuf> = if let Some(custom) = target_dir.filter(|s| !s.trim().is_empty())
    {
        vec![expand_path(custom)]
    } else if let Some(home) = dirs::home_dir() {
        match scope_str {
            "downloads" => vec![home.join("Downloads")],
            "user_folders" => platform::capabilities::user_media_and_doc_dirs(&home),
            _ => {
                let mut dirs_to_scan = Vec::new();
                if let Ok(entries) = fs::read_dir(&home) {
                    for entry in entries.flatten() {
                        let p = entry.path();
                        let Ok(meta) = fs::symlink_metadata(&p) else {
                            continue;
                        };
                        if is_symlink_or_reparse(&meta) || !meta.is_dir() {
                            continue;
                        }
                        let name = entry.file_name().to_string_lossy().to_string();
                        if name.starts_with('.') || platform::capabilities::is_excluded_home_scan_dir(&name) {
                            continue;
                        }
                        dirs_to_scan.push(p);
                    }
                }
                if dirs_to_scan.is_empty() {
                    platform::capabilities::user_media_and_doc_dirs(&home)
                } else {
                    dirs_to_scan
                }
            }
        }
    } else {
        return Vec::new();
    };

    let mut files: Vec<LargeFileItem> = base_paths
        .into_par_iter()
        .filter(|base| base.exists())
        .flat_map(|base| {
            let mut local_files = Vec::new();
            for entry in WalkDir::new(&base)
                .min_depth(1)
                .max_depth(8)
                .follow_links(false)
                .into_iter()
                .filter_entry(|e| {
                    let name = e.file_name().to_string_lossy();
                    #[cfg(target_os = "windows")]
                    let not_reparse = e
                        .metadata()
                        .map(|m| !is_symlink_or_reparse(&m))
                        .unwrap_or(false);
                    #[cfg(not(target_os = "windows"))]
                    let not_reparse = !e.file_type().is_symlink();
                    not_reparse
                        && !name.starts_with('.')
                        && !matches!(
                            name.as_ref(),
                            "node_modules"
                                | ".git"
                                | "target"
                                | ".venv"
                                | "Pods"
                                | "CloudStorage"
                                | "AppData"
                        )
                })
                .filter_map(|e| e.ok())
            {
                if entry.file_type().is_file() {
                    if let Ok(meta) = entry.metadata() {
                        if meta.len() >= min_bytes {
                            if let Some(item) = make_large_file_item(entry.path(), &meta) {
                                local_files.push(item);
                            }
                        }
                    }
                }
            }
            local_files
        })
        .collect();

    files.sort_by_key(|b| std::cmp::Reverse(b.size_bytes));
    files
}

/// Scan Downloads, Desktop, and Documents for forgotten installers & archives >= 5 MB.
/// Automatically adapts installer extensions to macOS (.dmg/.pkg/.xip) vs Windows (.exe/.msi/.msix).
pub fn scan_installers_and_archives() -> Vec<LargeFileItem> {
    let Some(home) = dirs::home_dir() else {
        return Vec::new();
    };

    let min_bytes: u64 = 5 * 1024 * 1024;
    let installer_exts = platform::capabilities::installer_and_archive_extensions();

    let dirs_to_scan = vec![
        home.join("Downloads"),
        home.join("Desktop"),
        home.join("Documents"),
    ];

    let mut items: Vec<LargeFileItem> = dirs_to_scan
        .into_par_iter()
        .filter(|d| d.exists())
        .flat_map(|base| {
            let is_downloads = base
                .file_name()
                .and_then(|n| n.to_str())
                .map(|n| n.eq_ignore_ascii_case("Downloads"))
                .unwrap_or(false);
            let mut local = Vec::new();
            for entry in WalkDir::new(&base)
                .min_depth(1)
                .max_depth(5)
                .follow_links(false)
                .into_iter()
                .filter_entry(|e| {
                    let name = e.file_name().to_string_lossy();
                    #[cfg(target_os = "windows")]
                    let not_reparse = e
                        .metadata()
                        .map(|m| !is_symlink_or_reparse(&m))
                        .unwrap_or(false);
                    #[cfg(not(target_os = "windows"))]
                    let not_reparse = !e.file_type().is_symlink();
                    not_reparse && !name.starts_with('.') && name != "node_modules"
                })
                .filter_map(|e| e.ok())
            {
                if entry.file_type().is_file() {
                    let ext = entry
                        .path()
                        .extension()
                        .and_then(|s| s.to_str())
                        .unwrap_or("")
                        .to_lowercase();
                    // On Windows, only flag .exe files inside Downloads (avoid flagging portable tools in Documents/Desktop)
                    if ext == "exe" && !is_downloads {
                        continue;
                    }
                    if installer_exts.contains(&ext.as_str()) {
                        if let Ok(meta) = entry.metadata() {
                            if meta.len() >= min_bytes {
                                if let Some(item) = make_large_file_item(entry.path(), &meta) {
                                    local.push(item);
                                }
                            }
                        }
                    }
                }
            }
            local
        })
        .collect();

    items.sort_by_key(|b| std::cmp::Reverse(b.size_bytes));
    items
}

fn classify_bucket_category(name: &str, is_applications: bool) -> &'static str {
    if is_applications {
        return "apps";
    }
    let lower = name.to_lowercase();
    if matches!(lower.as_str(), "library" | "appdata") {
        "library"
    } else if lower == "downloads" {
        "downloads"
    } else if matches!(lower.as_str(), "movies" | "videos" | "pictures" | "music") {
        "media"
    } else if lower.starts_with('.') {
        "dev_hidden"
    } else if matches!(
        lower.as_str(),
        "code" | "projects" | "dev" | "workspace" | "workspaces" | "repos" | "go" | "src"
    ) {
        "projects"
    } else {
        "other"
    }
}

/// Compute a fast top-level storage breakdown across OS application directories and major home folders.
pub fn scan_storage_overview() -> StorageOverview {
    let disks = get_disk_stats();
    let primary = disks.iter().find(|d| d.is_primary).or(disks.first());
    let disk_total_bytes = primary.map(|d| d.total_bytes).unwrap_or(0);
    let disk_used_bytes = primary.map(|d| d.used_bytes).unwrap_or(0);
    let disk_available_bytes = primary.map(|d| d.available_bytes).unwrap_or(0);

    let mut targets: Vec<(String, PathBuf, bool)> =
        platform::capabilities::storage_overview_extra_roots();

    if let Some(home) = dirs::home_dir() {
        if let Ok(entries) = fs::read_dir(&home) {
            for entry in entries.flatten() {
                let p = entry.path();
                let Ok(meta) = fs::symlink_metadata(&p) else {
                    continue;
                };
                if is_symlink_or_reparse(&meta) || !meta.is_dir() {
                    continue;
                }
                let name = entry.file_name().to_string_lossy().to_string();
                if matches!(
                    name.as_str(),
                    ".Trash" | ".DS_Store" | "Application Data" | "Local Settings" | "Recent"
                ) {
                    continue;
                }
                targets.push((name, p, false));
            }
        }
    }

    let mut buckets: Vec<StorageBucket> = targets
        .into_par_iter()
        .filter_map(|(name, path, is_apps)| {
            let size_bytes = fast_dir_bytes(&path);
            if size_bytes < 50 * 1024 * 1024 {
                return None;
            }
            let category = classify_bucket_category(&name, is_apps).to_string();
            let path_str = path.to_string_lossy().to_string();
            Some(StorageBucket {
                id: format!("bucket-{}", path_str),
                name,
                path: path_str,
                size_bytes,
                category,
                is_dir: true,
            })
        })
        .collect();

    buckets.sort_by_key(|b| std::cmp::Reverse(b.size_bytes));
    buckets.truncate(18);

    let total_scanned_bytes = buckets
        .iter()
        .fold(0u64, |acc, b| acc.saturating_add(b.size_bytes));

    StorageOverview {
        total_scanned_bytes,
        disk_total_bytes,
        disk_used_bytes,
        disk_available_bytes,
        buckets,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_classify_bucket_category() {
        assert_eq!(classify_bucket_category("Applications", true), "apps");
        assert_eq!(classify_bucket_category("Program Files", true), "apps");
        assert_eq!(classify_bucket_category("CODE", false), "projects");
        assert_eq!(classify_bucket_category("Library", false), "library");
        assert_eq!(classify_bucket_category("AppData", false), "library");
        assert_eq!(classify_bucket_category("Downloads", false), "downloads");
        assert_eq!(classify_bucket_category("Videos", false), "media");
        assert_eq!(classify_bucket_category(".nvm", false), "dev_hidden");
    }
}
