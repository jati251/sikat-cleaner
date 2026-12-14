use crate::core::fs_utils::{
    categorize_extension, is_safe_to_delete, validate_scannable_dir,
};
#[cfg(target_os = "windows")]
use crate::core::fs_utils::is_symlink_or_reparse;
use crate::models::{DuplicateFile, DuplicateGroup, DuplicateScanSummary};
use rayon::prelude::*;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
#[cfg(unix)]
use std::os::unix::fs::MetadataExt as UnixMetadataExt;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use walkdir::WalkDir;

const PARTIAL_HASH_BYTES: usize = 4096;

struct FileEntry {
    path: PathBuf,
    size: u64,
    modified: i64,
    #[cfg(unix)]
    dev_ino: (u64, u64),
}

fn read_up_to(file: &mut File, buf: &mut [u8]) -> std::io::Result<usize> {
    let mut total = 0;
    while total < buf.len() {
        match file.read(&mut buf[total..]) {
            Ok(0) => break,
            Ok(n) => total += n,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e),
        }
    }
    Ok(total)
}

fn hash_file_partial(path: &Path, file_size: u64) -> Option<[u8; 32]> {
    let mut file = File::open(path).ok()?;
    let mut buf = [0u8; PARTIAL_HASH_BYTES];
    let n = read_up_to(&mut file, &mut buf).ok()?;
    let mut hasher = Sha256::new();
    hasher.update(&buf[..n]);

    // For larger files, also hash the last 4KB to quickly distinguish files with shared headers
    // (such as MP4, ZIP, PDF, or VM images) before falling back to full SHA-256.
    if file_size > (PARTIAL_HASH_BYTES as u64) * 2
        && file
            .seek(SeekFrom::End(-(PARTIAL_HASH_BYTES as i64)))
            .is_ok()
    {
        if let Ok(tail_n) = read_up_to(&mut file, &mut buf) {
            hasher.update(&buf[..tail_n]);
        }
    }

    Some(hasher.finalize().into())
}

fn hash_file_full(path: &Path) -> Option<String> {
    let mut file = File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];

    loop {
        match file.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => hasher.update(&buf[..n]),
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(_) => return None,
        }
    }

    let digest = hasher.finalize();
    let mut hex = String::with_capacity(digest.len() * 2);
    for b in digest {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{b:02x}");
    }
    Some(hex)
}

/// Fast 3-stage duplicate file finder:
/// 1) Group files by exact byte size (deduplicating hardlinks on Unix)
/// 2) Partial 4KB SHA-256 filter in parallel
/// 3) Full SHA-256 verification in parallel
pub fn scan_duplicates(
    target_dir: Option<String>,
    min_size_mb: Option<u64>,
) -> Result<DuplicateScanSummary, String> {
    let min_bytes = min_size_mb.unwrap_or(1).max(1).saturating_mul(1024 * 1024);

    let base_paths: Vec<PathBuf> = if let Some(custom) = target_dir.filter(|s| !s.trim().is_empty())
    {
        vec![validate_scannable_dir(&custom)?]
    } else if let Some(home) = dirs::home_dir() {
        vec![
            home.join("Downloads"),
            home.join("Documents"),
            home.join("Desktop"),
            home.join("Pictures"),
        ]
    } else {
        return Ok(empty_duplicate_summary());
    };

    // Stage 1: Collect candidate files grouped by exact size
    let entries: Vec<FileEntry> = base_paths
        .into_par_iter()
        .filter(|base| base.exists())
        .flat_map(|base| {
            let mut local = Vec::new();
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
                        && name != "node_modules"
                        && name != "target"
                        && name != "AppData"
                        && !name.ends_with(".photoslibrary")
                        && !name.ends_with(".app")
                })
                .filter_map(|e| e.ok())
            {
                if entry.file_type().is_file() {
                    if let Ok(meta) = entry.metadata() {
                        let size = meta.len();
                        if size >= min_bytes {
                            let modified = meta
                                .modified()
                                .ok()
                                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                                .map(|d| d.as_secs() as i64)
                                .unwrap_or(0);
                            local.push(FileEntry {
                                path: entry.path().to_path_buf(),
                                size,
                                modified,
                                #[cfg(unix)]
                                dev_ino: (meta.dev(), meta.ino()),
                            });
                        }
                    }
                }
            }
            local
        })
        .collect();

    let mut by_size: HashMap<u64, Vec<FileEntry>> = HashMap::new();
    #[cfg(unix)]
    let mut seen_inodes: HashSet<(u64, u64)> = HashSet::with_capacity(entries.len());
    for e in entries {
        #[cfg(unix)]
        if !seen_inodes.insert(e.dev_ino) {
            // Hardlink to an already-seen inode; deleting it frees 0 bytes.
            continue;
        }
        by_size.entry(e.size).or_default().push(e);
    }

    let size_candidates: Vec<FileEntry> = by_size
        .into_values()
        .filter(|group| group.len() >= 2)
        .flatten()
        .filter(|e| is_safe_to_delete(&e.path.to_string_lossy()))
        .collect();

    // Stage 2: Partial 4KB (head + tail) hash to quickly eliminate distinct files of identical size
    let partial_hashed: Vec<((u64, [u8; 32]), FileEntry)> = size_candidates
        .into_par_iter()
        .filter_map(|entry| {
            let p_hash = hash_file_partial(&entry.path, entry.size)?;
            Some(((entry.size, p_hash), entry))
        })
        .collect();

    let mut by_partial: HashMap<(u64, [u8; 32]), Vec<FileEntry>> = HashMap::new();
    for (key, entry) in partial_hashed {
        by_partial.entry(key).or_default().push(entry);
    }

    let full_candidates: Vec<FileEntry> = by_partial
        .into_values()
        .filter(|group| group.len() >= 2)
        .flatten()
        .collect();

    // Stage 3: Full SHA-256 verification
    let full_hashed: Vec<(String, FileEntry)> = full_candidates
        .into_par_iter()
        .filter_map(|entry| {
            let full_hash = hash_file_full(&entry.path)?;
            Some((full_hash, entry))
        })
        .collect();

    let mut by_full_hash: HashMap<String, Vec<FileEntry>> = HashMap::new();
    for (hash, entry) in full_hashed {
        by_full_hash.entry(hash).or_default().push(entry);
    }

    let mut groups: Vec<DuplicateGroup> = by_full_hash
        .into_iter()
        .filter(|(_, files)| files.len() >= 2)
        .map(|(hash, mut files)| {
            files.sort_by_key(|f| f.modified);
            let size_bytes = files[0].size;
            let wasted_bytes = size_bytes.saturating_mul((files.len() - 1) as u64);

            let dup_files: Vec<DuplicateFile> = files
                .into_iter()
                .map(|f| {
                    let path_str = f.path.to_string_lossy().to_string();
                    let name = f
                        .path
                        .file_name()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .to_string();
                    let ext = f
                        .path
                        .extension()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .to_lowercase();
                    let file_type = categorize_extension(&ext);
                    DuplicateFile {
                        id: format!("dup-{}", path_str),
                        name,
                        path: path_str,
                        size_bytes: f.size,
                        last_modified: f.modified,
                        extension: ext,
                        file_type,
                    }
                })
                .collect();

            DuplicateGroup {
                hash,
                size_bytes,
                wasted_bytes,
                files: dup_files,
            }
        })
        .collect();

    groups.sort_by_key(|g| std::cmp::Reverse(g.wasted_bytes));

    let total_groups = groups.len();
    let total_duplicate_files = groups.iter().map(|g| g.files.len() - 1).sum();
    let total_wasted_bytes = groups
        .iter()
        .fold(0u64, |acc, g| acc.saturating_add(g.wasted_bytes));

    Ok(DuplicateScanSummary {
        total_groups,
        total_duplicate_files,
        total_wasted_bytes,
        groups,
    })
}

fn empty_duplicate_summary() -> DuplicateScanSummary {
    DuplicateScanSummary {
        total_groups: 0,
        total_duplicate_files: 0,
        total_wasted_bytes: 0,
        groups: Vec::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::io::Write;

    #[test]
    fn test_scan_duplicates_detects_exact_copies() {
        let tmp = std::env::temp_dir().join(format!("sikat_test_dups_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();

        let payload = vec![42u8; 1_100_000];
        let diff_payload = vec![99u8; 1_100_000];

        fs::File::create(tmp.join("copy1.bin"))
            .unwrap()
            .write_all(&payload)
            .unwrap();
        fs::File::create(tmp.join("copy2.bin"))
            .unwrap()
            .write_all(&payload)
            .unwrap();
        fs::File::create(tmp.join("unique.bin"))
            .unwrap()
            .write_all(&diff_payload)
            .unwrap();

        let summary = scan_duplicates(Some(tmp.to_string_lossy().to_string()), Some(1)).unwrap();
        assert_eq!(summary.total_groups, 1);
        assert_eq!(summary.total_duplicate_files, 1);
        assert_eq!(summary.total_wasted_bytes, 1_100_000);

        let err = scan_duplicates(Some("/definitely_missing_xyz_999".to_string()), Some(1));
        assert!(err.is_err());

        let _ = fs::remove_dir_all(&tmp);
    }
}
