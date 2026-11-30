use crate::cleaner::disk_util::{categorize_extension, expand_path, is_safe_to_delete};
use crate::cleaner::system_info::get_disk_stats;
use crate::models::{LensFolderResponse, LensNode};
use rayon::prelude::*;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Mutex, OnceLock, RwLock};
use std::time::{Duration, Instant, UNIX_EPOCH};

#[cfg(unix)]
use std::os::unix::fs::MetadataExt;

/// Safety depth guard to avoid runaway recursion on anomalous filesystems.
const MAX_SCAN_DEPTH: usize = 64;

/// Cache directory size aggregates up to this relative depth so drilling down
/// from `/` -> `/Users` -> `/Users/<name>` -> `Library` is instantaneous.
const MAX_CACHE_DEPTH: usize = 5;

/// TTL for cached Space Lens directory entries.
const LENS_CACHE_TTL: Duration = Duration::from_secs(300);

/// Number of lock shards for hardlink inode deduplication (eliminates mutex
/// contention across Rayon worker threads on hardlink-heavy pnpm trees).
const HARDLINK_SHARDS: usize = 64;

#[derive(Clone, Copy)]
struct CachedDirStat {
    size_bytes: u64,
    item_count: usize,
    cached_at: Instant,
}

static LENS_DIR_CACHE: OnceLock<RwLock<HashMap<PathBuf, CachedDirStat>>> = OnceLock::new();

fn dir_cache() -> &'static RwLock<HashMap<PathBuf, CachedDirStat>> {
    LENS_DIR_CACHE.get_or_init(|| RwLock::new(HashMap::new()))
}

/// Clear the Space Lens directory cache (called on explicit Rescan or after deletions).
pub fn invalidate_lens_cache() {
    if let Ok(mut guard) = dir_cache().write() {
        guard.clear();
    }
}

fn get_cached_dir_stat(path: &Path) -> Option<(u64, usize)> {
    let guard = dir_cache().read().ok()?;
    let entry = guard.get(path)?;
    if entry.cached_at.elapsed() <= LENS_CACHE_TTL {
        Some((entry.size_bytes, entry.item_count))
    } else {
        None
    }
}

fn put_cached_dir_stat(path: &Path, size_bytes: u64, item_count: usize) {
    if let Ok(mut guard) = dir_cache().write() {
        // Bound cache size to avoid unbounded memory growth on huge trees
        if guard.len() > 25_000 {
            let now = Instant::now();
            guard.retain(|_, v| now.duration_since(v.cached_at) <= LENS_CACHE_TTL);
            if guard.len() > 25_000 {
                guard.clear();
            }
        }
        guard.insert(
            path.to_path_buf(),
            CachedDirStat {
                size_bytes,
                item_count,
                cached_at: Instant::now(),
            },
        );
    }
}

/// Shared state across parallel traversal threads for sharded hardlink
/// deduplication and permission-denied tracking.
struct ScanContext {
    hardlink_shards: Vec<Mutex<HashSet<(u64, u64)>>>,
    skipped_dirs: AtomicUsize,
}

impl ScanContext {
    fn new() -> Self {
        let mut hardlink_shards = Vec::with_capacity(HARDLINK_SHARDS);
        for _ in 0..HARDLINK_SHARDS {
            hardlink_shards.push(Mutex::new(HashSet::new()));
        }
        Self {
            hardlink_shards,
            skipped_dirs: AtomicUsize::new(0),
        }
    }

    fn record_skipped(&self) {
        self.skipped_dirs.fetch_add(1, Ordering::Relaxed);
    }

    fn skipped_count(&self) -> usize {
        self.skipped_dirs.load(Ordering::Relaxed)
    }

    #[cfg(unix)]
    fn allocated_file_size(&self, meta: &fs::Metadata) -> u64 {
        // Deduplicate hardlinks without locking on the 99.9% single-link fast path
        if meta.nlink() > 1 {
            let ino = meta.ino();
            let key = (meta.dev(), ino);
            let shard_idx = (ino as usize) & (HARDLINK_SHARDS - 1);
            let mut guard = self.hardlink_shards[shard_idx]
                .lock()
                .unwrap_or_else(|e| e.into_inner());
            if !guard.insert(key) {
                return 0;
            }
        }
        // Use physical allocated disk blocks (512-byte units) so sparse files
        // and cloud-only iCloud dataless files reflect actual SSD usage.
        meta.blocks().saturating_mul(512)
    }

    #[cfg(not(unix))]
    fn allocated_file_size(&self, meta: &fs::Metadata) -> u64 {
        meta.len()
    }
}

/// Skip macOS virtual/synthetic root entries and APFS mount points that would
/// otherwise cause massive double-counting (e.g. `/System/Volumes/Data` mirrors
/// `/Users`, `/Applications`, `/Library`, `/private`, and `/opt` via firmlinks).
fn should_skip_root_entry(name: &str, is_root: bool) -> bool {
    if name == "$RECYCLE.BIN" {
        return true;
    }
    if is_root {
        matches!(
            name,
            ".file" | ".vol" | ".nofollow" | ".resolve" | ".VolumeIcon.icns" | "dev"
        )
    } else {
        false
    }
}

/// Skip descending into macOS APFS volume mount points, virtual filesystems,
/// and FileProvider CloudStorage mounts (which can block on remote/MTP I/O)
/// during recursive size aggregation so we never double-count or hang.
fn should_skip_recursive_dir(path: &Path) -> bool {
    if path == Path::new("/System/Volumes") || path == Path::new("/dev") {
        return true;
    }
    if path.file_name().and_then(|n| n.to_str()) == Some("CloudStorage") {
        if let Some(parent) = path.parent() {
            if parent.file_name().and_then(|n| n.to_str()) == Some("Library") {
                return true;
            }
        }
    }
    false
}

#[cfg(unix)]
fn is_external_volume_mount(
    parent_path: &Path,
    parent_dev: Option<u64>,
    meta: &fs::Metadata,
) -> bool {
    if parent_path == Path::new("/Volumes") {
        if let Some(p_dev) = parent_dev {
            return meta.dev() != p_dev;
        }
    }
    false
}

#[cfg(not(unix))]
fn is_external_volume_mount(
    _parent_path: &Path,
    _parent_dev: Option<u64>,
    _meta: &fs::Metadata,
) -> bool {
    false
}

pub fn scan_folder_lens(
    target_path: Option<String>,
    force_refresh: bool,
) -> Result<LensFolderResponse, String> {
    if force_refresh {
        invalidate_lens_cache();
    }

    let path = match target_path {
        Some(p) if !p.trim().is_empty() => {
            let p_trim = p.trim();
            if p_trim == "~" || p_trim.starts_with("~/") || p_trim.starts_with('/') {
                expand_path(p_trim)
            } else if let Some(home) = dirs::home_dir() {
                // Relative shortcut like "Downloads", "Documents", "Desktop", "Movies"
                let candidate = home.join(p_trim);
                if candidate.exists() {
                    candidate
                } else {
                    PathBuf::from(p_trim)
                }
            } else {
                PathBuf::from(p_trim)
            }
        }
        _ => dirs::home_dir().unwrap_or_else(|| PathBuf::from("/")),
    };

    let current_path_str = path.to_string_lossy().to_string();
    let is_root = current_path_str == "/";
    let current_name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| {
            if is_root {
                "Macintosh HD".to_string()
            } else {
                "Root".to_string()
            }
        });

    let parent_path = path.parent().map(|p| p.to_string_lossy().to_string());

    if !path.exists() {
        return Ok(LensFolderResponse {
            current_path: current_path_str,
            current_name,
            parent_path,
            total_bytes: 0,
            children: vec![],
            permission_denied: false,
            error_message: Some(format!("Directory does not exist: {}", path.display())),
            skipped_count: 0,
            disk_total_bytes: None,
            disk_used_bytes: None,
        });
    }

    let read_entries = match fs::read_dir(&path) {
        Ok(entries) => entries,
        Err(e) => {
            let is_permission = e.kind() == std::io::ErrorKind::PermissionDenied
                || e.raw_os_error() == Some(1); // EPERM (Operation not permitted)

            return Ok(LensFolderResponse {
                current_path: current_path_str,
                current_name,
                parent_path,
                total_bytes: 0,
                children: vec![],
                permission_denied: is_permission,
                error_message: Some(if is_permission {
                    "macOS requires Full Disk Access permission to view and analyze this folder."
                        .to_string()
                } else {
                    format!("Failed to read directory: {}", e)
                }),
                skipped_count: usize::from(is_permission),
                disk_total_bytes: None,
                disk_used_bytes: None,
            });
        }
    };

    let entries_vec: Vec<fs::DirEntry> = read_entries
        .filter_map(|e| e.ok())
        .filter(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            !should_skip_root_entry(&name, is_root)
        })
        .collect();

    let ctx = ScanContext::new();

    #[cfg(unix)]
    let parent_dev = fs::symlink_metadata(&path).ok().map(|m| m.dev());
    #[cfg(not(unix))]
    let parent_dev: Option<u64> = None;

    let children: Vec<LensNode> = entries_vec
        .into_par_iter()
        .filter_map(|entry| {
            let entry_path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            let entry_path_str = entry_path.to_string_lossy().to_string();
            let is_protected = !is_safe_to_delete(&entry_path_str);

            if let Ok(meta) = entry.metadata() {
                if meta.file_type().is_symlink() {
                    return None;
                }

                let modified = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_secs() as i64)
                    .unwrap_or(0);

                if meta.is_dir() {
                    let (size, count) = if is_external_volume_mount(&path, parent_dev, &meta) {
                        (0, 0)
                    } else if let Some(cached) = get_cached_dir_stat(&entry_path) {
                        cached
                    } else {
                        get_dir_size_parallel(&entry_path, 0, &ctx)
                    };
                    Some(LensNode {
                        id: format!("dir-{}", entry_path_str),
                        name,
                        path: entry_path_str,
                        is_dir: true,
                        size_bytes: size,
                        item_count: Some(count),
                        extension: None,
                        file_type: "folder".to_string(),
                        last_modified: modified,
                        is_protected,
                    })
                } else if meta.is_file() {
                    let ext = entry_path
                        .extension()
                        .map(|e| e.to_string_lossy().to_lowercase())
                        .unwrap_or_default();
                    let file_type = categorize_extension(&ext);
                    let size_bytes = ctx.allocated_file_size(&meta);
                    Some(LensNode {
                        id: format!("file-{}", entry_path_str),
                        name,
                        path: entry_path_str,
                        is_dir: false,
                        size_bytes,
                        item_count: None,
                        extension: if ext.is_empty() { None } else { Some(ext) },
                        file_type,
                        last_modified: modified,
                        is_protected,
                    })
                } else {
                    None
                }
            } else {
                ctx.record_skipped();
                // If metadata reading is restricted, still present the folder item
                Some(LensNode {
                    id: format!("dir-{}", entry_path_str),
                    name,
                    path: entry_path_str,
                    is_dir: true,
                    size_bytes: 0,
                    item_count: Some(0),
                    extension: None,
                    file_type: "folder".to_string(),
                    last_modified: 0,
                    is_protected: true,
                })
            }
        })
        .collect();

    let mut sorted_children = children;
    sorted_children.sort_by_key(|b| std::cmp::Reverse(b.size_bytes));

    let total_bytes = sorted_children.iter().map(|c| c.size_bytes).sum();

    let (disk_total_bytes, disk_used_bytes) = if is_root {
        get_disk_stats()
            .into_iter()
            .find(|d| d.mount_point == "/")
            .map(|d| (Some(d.total_bytes), Some(d.used_bytes)))
            .unwrap_or((None, None))
    } else {
        (None, None)
    };

    Ok(LensFolderResponse {
        current_path: current_path_str,
        current_name,
        parent_path,
        total_bytes,
        children: sorted_children,
        permission_denied: false,
        error_message: None,
        skipped_count: ctx.skipped_count(),
        disk_total_bytes,
        disk_used_bytes,
    })
}

/// Recursively compute total allocated bytes and item count for a directory
/// using Rayon work-stealing parallelism across subdirectories.
fn get_dir_size_parallel(path: &Path, depth: usize, ctx: &ScanContext) -> (u64, usize) {
    if depth >= MAX_SCAN_DEPTH || should_skip_recursive_dir(path) {
        return (0, 0);
    }

    let entries = match fs::read_dir(path) {
        Ok(rd) => rd,
        Err(_) => {
            ctx.record_skipped();
            return (0, 0);
        }
    };

    #[cfg(unix)]
    let current_dev = if path == Path::new("/Volumes") {
        fs::symlink_metadata(path).ok().map(|m| m.dev())
    } else {
        None
    };
    #[cfg(not(unix))]
    let current_dev: Option<u64> = None;

    let mut local_size: u64 = 0;
    let mut local_count: usize = 0;
    let mut subdirs: Vec<PathBuf> = Vec::new();

    for entry_res in entries {
        let entry = match entry_res {
            Ok(e) => e,
            Err(_) => {
                ctx.record_skipped();
                continue;
            }
        };

        let file_type = match entry.file_type() {
            Ok(ft) => ft,
            Err(_) => {
                ctx.record_skipped();
                continue;
            }
        };

        if file_type.is_symlink() {
            continue;
        }

        local_count += 1;

        if file_type.is_dir() {
            let sub_path = entry.path();
            if should_skip_recursive_dir(&sub_path) {
                continue;
            }
            if path == Path::new("/Volumes") {
                if let Ok(meta) = entry.metadata() {
                    if is_external_volume_mount(path, current_dev, &meta) {
                        continue;
                    }
                }
            }
            subdirs.push(sub_path);
        } else if file_type.is_file() {
            if let Ok(meta) = entry.metadata() {
                local_size = local_size.saturating_add(ctx.allocated_file_size(&meta));
            }
        }
    }

    let result = if subdirs.is_empty() {
        (local_size, local_count)
    } else if subdirs.len() == 1 {
        let (sub_size, sub_count) = get_dir_size_parallel(&subdirs[0], depth + 1, ctx);
        (local_size.saturating_add(sub_size), local_count + sub_count)
    } else {
        let (sub_size, sub_count) = subdirs
            .into_par_iter()
            .map(|sub| get_dir_size_parallel(&sub, depth + 1, ctx))
            .reduce(|| (0, 0), |a, b| (a.0.saturating_add(b.0), a.1 + b.1));
        (local_size.saturating_add(sub_size), local_count + sub_count)
    };

    if depth <= MAX_CACHE_DEPTH {
        put_cached_dir_stat(path, result.0, result.1);
    }

    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_scan_relative_shortcut() {
        let res = scan_folder_lens(Some("Downloads".to_string()), false);
        assert!(res.is_ok());
        let folder = res.unwrap();
        assert!(folder.current_path.contains("Downloads"));
    }

    #[test]
    fn test_scan_tilde_shortcut() {
        let res = scan_folder_lens(Some("~/Downloads".to_string()), false);
        assert!(res.is_ok());
        let folder = res.unwrap();
        assert!(folder.current_path.contains("Downloads"));
    }

    #[test]
    fn test_scan_non_existent() {
        let res = scan_folder_lens(Some("/does_not_exist_xyz_12345".to_string()), false);
        assert!(res.is_ok());
        let folder = res.unwrap();
        assert!(folder.error_message.is_some());
        assert_eq!(folder.children.len(), 0);
    }

    #[test]
    fn test_scan_protected_folder() {
        let res = scan_folder_lens(Some("~/Library/Safari".to_string()), false);
        assert!(res.is_ok());
    }

    #[test]
    #[ignore]
    fn test_scan_root_full_accuracy() {
        let ctx = ScanContext::new();
        for dir in [
            "/Applications",
            "/Library",
            "/opt",
            "/private",
            "/System",
            "/usr",
            "/Users",
        ] {
            let t0 = std::time::Instant::now();
            let (sz, cnt) = get_dir_size_parallel(Path::new(dir), 0, &ctx);
            println!(
                "  {:15} {:8.2} GB | {:9} items | {:.2}s",
                dir,
                sz as f64 / 1e9,
                cnt,
                t0.elapsed().as_secs_f64()
            );
        }
        println!("Total skipped dirs: {}", ctx.skipped_count());
    }
}
