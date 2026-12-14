use crate::core::dev_junk;
use crate::core::fs_utils::{delete_path, get_path_size};
use crate::core::lens;
use crate::core::scan_summary::build_summary;
use crate::models::{CleanItem, CleanResult, ScanSummary};
use crate::platform;
use rayon::prelude::*;
use std::collections::HashSet;

pub fn run_smart_scan() -> ScanSummary {
    let (sys_summary, dev_summary) =
        rayon::join(platform::system_junk::scan_system_junk, dev_junk::scan_developer_junk);

    let mut seen_paths: HashSet<String> = HashSet::new();
    let mut combined_items: Vec<CleanItem> = Vec::new();

    // Prefer developer junk categorization when a path overlaps
    for item in dev_summary.items.into_iter().chain(sys_summary.items) {
        if seen_paths.insert(item.path.clone()) {
            combined_items.push(item);
        }
    }

    build_summary(combined_items)
}

pub fn clean_items(paths: Vec<String>, use_trash: bool) -> CleanResult {
    let mut seen: HashSet<String> = HashSet::new();
    let unique_paths: Vec<String> = paths
        .into_iter()
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty() && seen.insert(p.clone()))
        .collect();

    // Measure pre-delete sizes in parallel via Rayon before sequential deletion
    let sized_paths: Vec<(String, u64, bool)> = unique_paths
        .into_par_iter()
        .map(|path_str| {
            let is_virtual = platform::safety::is_virtual_clean_target(&path_str);
            let before_size = platform::safety::virtual_target_size(&path_str)
                .unwrap_or_else(|| get_path_size(&path_str));
            (path_str, before_size, is_virtual)
        })
        .collect();

    let mut reclaimed_bytes: u64 = 0;
    let mut deleted_count: usize = 0;
    let mut failed_items: Vec<String> = Vec::new();

    for (path_str, before_size, is_virtual) in sized_paths {
        match delete_path(&path_str, use_trash) {
            Ok(_) => {
                let p = std::path::Path::new(&path_str);
                let after_size = if !is_virtual
                    && !platform::safety::should_empty_in_place(p)
                    && !p.exists()
                {
                    0
                } else {
                    platform::safety::virtual_target_size(&path_str)
                        .unwrap_or_else(|| get_path_size(&path_str))
                };
                reclaimed_bytes =
                    reclaimed_bytes.saturating_add(before_size.saturating_sub(after_size));
                deleted_count += 1;
            }
            Err(e) => {
                let after_size = platform::safety::virtual_target_size(&path_str)
                    .unwrap_or_else(|| get_path_size(&path_str));
                reclaimed_bytes =
                    reclaimed_bytes.saturating_add(before_size.saturating_sub(after_size));
                failed_items.push(format!("{}: {}", path_str, e));
            }
        }
    }

    if deleted_count > 0 || reclaimed_bytes > 0 {
        lens::invalidate_lens_cache();
    }

    CleanResult {
        success: failed_items.is_empty(),
        reclaimed_bytes,
        deleted_count,
        failed_items,
    }
}
