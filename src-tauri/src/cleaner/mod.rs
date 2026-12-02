pub mod apps;
pub mod dev_junk;
pub mod disk_util;
pub mod duplicates;
pub mod large_files;
pub mod lens;
pub mod optimizer;
pub mod privacy;
pub mod repair;
pub mod startup;
pub mod system_info;
pub mod system_junk;

use crate::cleaner::disk_util::delete_path;
use crate::models::{CleanItem, CleanResult, ScanSummary};
use std::collections::HashSet;

pub fn run_smart_scan() -> ScanSummary {
    let (sys_summary, dev_summary) =
        rayon::join(system_junk::scan_system_junk, dev_junk::scan_developer_junk);

    let mut seen_paths: HashSet<String> = HashSet::new();
    let mut combined_items: Vec<CleanItem> = Vec::new();

    // Prefer developer junk categorization when a path overlaps
    for item in dev_summary.items.into_iter().chain(sys_summary.items) {
        if seen_paths.insert(item.path.clone()) {
            combined_items.push(item);
        }
    }

    system_junk::build_summary(combined_items)
}

pub fn clean_items(paths: Vec<String>, use_trash: bool) -> CleanResult {
    let mut reclaimed_bytes: u64 = 0;
    let mut deleted_count: usize = 0;
    let mut failed_items: Vec<String> = Vec::new();

    // Deduplicate input paths so we never double-delete or double-count reclaimed space
    let mut seen: HashSet<String> = HashSet::new();

    for path_str in paths {
        if !seen.insert(path_str.clone()) {
            continue;
        }

        let before_size = disk_util::get_path_size(&path_str);
        match delete_path(&path_str, use_trash) {
            Ok(_) => {
                let after_size = disk_util::get_path_size(&path_str);
                reclaimed_bytes += before_size.saturating_sub(after_size);
                deleted_count += 1;
            }
            Err(e) => {
                // Still account for partial reclamation (e.g., emptying ~/.Trash or ~/Library/Logs)
                let after_size = disk_util::get_path_size(&path_str);
                reclaimed_bytes += before_size.saturating_sub(after_size);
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
