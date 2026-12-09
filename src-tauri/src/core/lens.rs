use crate::core::fs_utils::{
    categorize_extension, expand_path, is_safe_to_delete, is_symlink_or_reparse, paths_equal,
};
use crate::core::system_monitor::get_disk_stats;
use crate::models::{LensFolderResponse, LensNode};
use crate::platform;
use rayon::prelude::*;
use std::collections::HashMap;
#[cfg(unix)]
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Mutex, OnceLock, RwLock};
use std::time::{Duration, Instant, UNIX_EPOCH};

#[cfg(unix)]
use std::os::unix::fs::MetadataExt;

const MAX_SCAN_DEPTH: usize = 64;
const MAX_CACHE_DEPTH: usize = 5;
const LENS_CACHE_TTL: Duration = Duration::from_secs(300);
#[cfg(unix)]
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

fn put_cached_dir_stats_batch(entries: Vec<(PathBuf, u64, usize)>) {
    if entries.is_empty() {
        return;
    }
    if let Ok(mut guard) = dir_cache().write() {
        let now = Instant::now();
        if guard.len() + entries.len() > 25_000 {
            guard.retain(|_, v| now.duration_since(v.cached_at) <= LENS_CACHE_TTL);
            if guard.len() + entries.len() > 25_000 {
                guard.clear();
            }
        }
        for (path, size_bytes, item_count) in entries {
            guard.insert(
                path,
                CachedDirStat {
                    size_bytes,
                    item_count,
                    cached_at: now,
                },
            );
        }
    }
}

struct ScanContext {
    #[cfg(unix)]
    hardlink_shards: Vec<Mutex<HashSet<(u64, u64)>>>,
    skipped_dirs: AtomicUsize,
    pending_cache: Mutex<Vec<(PathBuf, u64, usize)>>,
}

impl ScanContext {
    fn new() -> Self {
        #[cfg(unix)]
        let hardlink_shards = {
            let mut shards = Vec::with_capacity(HARDLINK_SHARDS);
            for _ in 0..HARDLINK_SHARDS {
                shards.push(Mutex::new(HashSet::new()));
            }
            shards
        };
        Self {
            #[cfg(unix)]
            hardlink_shards,
            skipped_dirs: AtomicUsize::new(0),
            pending_cache: Mutex::new(Vec::new()),
        }
    }

    fn record_cache(&self, path: &Path, size_bytes: u64, item_count: usize) {
        if let Ok(mut guard) = self.pending_cache.lock() {
            if guard.len() < 10_000 {
                guard.push((path.to_path_buf(), size_bytes, item_count));
            }
        }
    }

    fn flush_cache(self) {
        if let Ok(entries) = self.pending_cache.into_inner() {
            put_cached_dir_stats_batch(entries);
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
        meta.blocks().saturating_mul(512)
    }

    #[cfg(not(unix))]
    fn allocated_file_size(&self, meta: &fs::Metadata) -> u64 {
        meta.len()
    }
}

fn should_skip_root_entry(name: &str, is_root: bool) -> bool {
    if name.eq_ignore_ascii_case("$recycle.bin")
        || name.eq_ignore_ascii_case("system volume information")
        || name.eq_ignore_ascii_case("pagefile.sys")
        || name.eq_ignore_ascii_case("hiberfil.sys")
        || name.eq_ignore_ascii_case("swapfile.sys")
        || name.eq_ignore_ascii_case("dumpstack.log.tmp")
        || name.eq_ignore_ascii_case("config.msi")
        || name.eq_ignore_ascii_case("documents and settings")
    {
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

fn should_skip_recursive_dir(path: &Path) -> bool {
    #[cfg(target_os = "macos")]
    {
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
    }

    #[cfg(target_os = "windows")]
    {
        if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
            let lower = name.to_lowercase();
            if matches!(
                lower.as_str(),
                "$recycle.bin"
                    | "system volume information"
                    | "config.msi"
                    | "documents and settings"
                    | "recovery"
            ) {
                return true;
            }
        }
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        if matches!(
            path.to_str(),
            Some("/proc") | Some("/sys") | Some("/dev") | Some("/run")
        ) {
            return true;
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

    let root_default = platform::capabilities::default_root_path();

    let path = match target_path {
        Some(p) if !p.trim().is_empty() => {
            let p_trim = p.trim();
            let raw = Path::new(p_trim);
            if p_trim == "~" || p_trim.starts_with("~/") || p_trim.starts_with("~\\") || raw.is_absolute() {
                expand_path(p_trim)
            } else if let Some(home) = dirs::home_dir() {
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
        _ => dirs::home_dir().unwrap_or_else(|| PathBuf::from(&root_default)),
    };

    let current_path_str = path.to_string_lossy().to_string();
    let is_root = path.parent().is_none() || paths_equal(&path, Path::new(&root_default));
    let current_name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| {
            if is_root {
                platform::capabilities::default_root_label()
            } else {
                current_path_str.clone()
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
                || e.raw_os_error() == Some(1)
                || e.raw_os_error() == Some(5);

            return Ok(LensFolderResponse {
                current_path: current_path_str,
                current_name,
                parent_path,
                total_bytes: 0,
                children: vec![],
                permission_denied: is_permission,
                error_message: Some(if is_permission {
                    platform::capabilities::permission_denied_message()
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
            let name = e.file_name();
            !should_skip_root_entry(&name.to_string_lossy(), is_root)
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

            if let Ok(meta) = fs::symlink_metadata(&entry_path) {
                if is_symlink_or_reparse(&meta) {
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

    let total_bytes = sorted_children
        .iter()
        .fold(0u64, |acc, c| acc.saturating_add(c.size_bytes));
    let skipped_count = ctx.skipped_count();
    ctx.flush_cache();

    let (disk_total_bytes, disk_used_bytes) = if is_root {
        let disks = get_disk_stats();
        disks
            .iter()
            .find(|d| paths_equal(Path::new(&d.mount_point), &path))
            .or_else(|| disks.iter().find(|d| d.is_primary))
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
        skipped_count,
        disk_total_bytes,
        disk_used_bytes,
    })
}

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

        let sub_path = entry.path();
        let meta = match fs::symlink_metadata(&sub_path) {
            Ok(m) => m,
            Err(_) => {
                ctx.record_skipped();
                continue;
            }
        };

        if is_symlink_or_reparse(&meta) {
            continue;
        }

        local_count += 1;

        if meta.is_dir() {
            if should_skip_recursive_dir(&sub_path) {
                continue;
            }
            if is_external_volume_mount(path, current_dev, &meta) {
                continue;
            }
            subdirs.push(sub_path);
        } else if meta.is_file() {
            local_size = local_size.saturating_add(ctx.allocated_file_size(&meta));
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
        ctx.record_cache(path, result.0, result.1);
    }

    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_scan_non_existent() {
        let res = scan_folder_lens(Some("/does_not_exist_xyz_12345".to_string()), false);
        assert!(res.is_ok());
        let folder = res.unwrap();
        assert!(folder.error_message.is_some());
        assert_eq!(folder.children.len(), 0);
    }
}
