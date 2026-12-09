use crate::core::dev_junk;
use crate::core::fs_utils::{delete_path, get_path_size};
use crate::core::lens;
use crate::core::scan_summary::build_summary;
use crate::models::{CleanItem, CleanResult, ScanSummary};
use crate::platform;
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
    let mut reclaimed_bytes: u64 = 0;
    let mut deleted_count: usize = 0;
    let mut failed_items: Vec<String> = Vec::new();

    let mut seen: HashSet<String> = HashSet::new();

    for path_str in paths {
        if !seen.insert(path_str.clone()) {
            continue;
        }

        let before_size = platform::safety::virtual_target_size(&path_str)
            .unwrap_or_else(|| get_path_size(&path_str));
        let is_virtual = platform::safety::is_virtual_clean_target(&path_str);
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
