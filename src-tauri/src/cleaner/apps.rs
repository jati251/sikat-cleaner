use crate::cleaner::disk_util::{
    delete_path, extract_plist_string_from_xml, get_path_size, is_safe_to_delete, read_plist_as_xml,
};
use crate::cleaner::system_junk::{build_summary, empty_summary};
use crate::models::{AppItem, CleanItem, ScanSummary};
use rayon::prelude::*;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

pub fn scan_applications() -> Vec<AppItem> {
    let mut app_dirs = vec![PathBuf::from("/Applications")];
    if let Some(home) = dirs::home_dir() {
        app_dirs.push(home.join("Applications"));
    }

    let mut app_paths: Vec<PathBuf> = Vec::new();

    for base_dir in &app_dirs {
        if !base_dir.exists() {
            continue;
        }

        if let Ok(entries) = fs::read_dir(base_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() && path.extension().map(|e| e == "app").unwrap_or(false) {
                    app_paths.push(path);
                }
            }
        }
    }

    // Inspect bundles concurrently across CPU threads
    let mut apps: Vec<AppItem> = app_paths
        .into_par_iter()
        .filter_map(|path| inspect_app_bundle(&path))
        .collect();

    // Sort apps alphabetically
    apps.sort_by_key(|a| a.name.to_lowercase());
    apps
}

fn inspect_app_bundle(app_path: &Path) -> Option<AppItem> {
    let file_stem = app_path.file_stem()?.to_string_lossy().to_string();

    // Don't show critical system apps in uninstaller to prevent accidents
    let protected_system_apps = [
        "Finder",
        "Safari",
        "System Settings",
        "App Store",
        "Calculator",
        "Calendar",
        "Contacts",
        "Maps",
        "Messages",
        "Music",
        "Photos",
        "Shortcuts",
        "Utilities",
    ];
    if protected_system_apps.contains(&file_stem.as_str()) {
        return None;
    }

    let info_plist = app_path.join("Contents/Info.plist");
    let mut bundle_id = String::new();
    let mut version = "1.0".to_string();
    let mut app_name = file_stem.clone();

    if info_plist.exists() {
        if let Some(content) = read_plist_as_xml(&info_plist) {
            if let Some(bid) = extract_plist_string_from_xml(&content, "CFBundleIdentifier") {
                bundle_id = bid;
            }
            if let Some(ver) =
                extract_plist_string_from_xml(&content, "CFBundleShortVersionString")
            {
                version = ver;
            }
            if let Some(name) = extract_plist_string_from_xml(&content, "CFBundleDisplayName") {
                if !name.is_empty() {
                    app_name = name;
                }
            } else if let Some(name) = extract_plist_string_from_xml(&content, "CFBundleName") {
                if !name.is_empty() {
                    app_name = name;
                }
            }
        }
    }

    if bundle_id.is_empty() {
        bundle_id = format!("com.local.{}", file_stem.to_lowercase().replace(' ', ""));
    }

    let app_path_str = app_path.to_string_lossy().to_string();
    let app_size = get_path_size(app_path);
    let (leftover_paths, leftovers_size) = find_app_leftovers(&app_name, &bundle_id);

    Some(AppItem {
        id: format!("app-{}", app_path_str),
        name: app_name,
        bundle_id,
        app_path: app_path_str,
        app_size,
        leftovers_size,
        total_size: app_size + leftovers_size,
        leftover_paths,
        version,
        icon: None,
    })
}

fn is_safe_single_segment(s: &str) -> bool {
    let trimmed = s.trim();
    !trimmed.is_empty()
        && trimmed != "."
        && trimmed != ".."
        && !trimmed.contains('/')
        && !trimmed.contains('\\')
}

/// Deep Pearcleaner-style scan for associated data in ~/Library for an application
fn find_app_leftovers(name: &str, bundle_id: &str) -> (Vec<String>, u64) {
    let mut paths = Vec::new();
    let mut total_size: u64 = 0;
    let home = match dirs::home_dir() {
        Some(h) => h,
        None => return (paths, 0),
    };

    let library = home.join("Library");
    let mut candidates: Vec<PathBuf> = Vec::new();

    if is_safe_single_segment(name) {
        candidates.push(library.join("Application Support").join(name));
        candidates.push(library.join("Caches").join(name));
        candidates.push(library.join("Logs").join(name));
    }
    if is_safe_single_segment(bundle_id) {
        candidates.push(library.join("Application Support").join(bundle_id));
        candidates.push(library.join("Caches").join(bundle_id));
        candidates.push(library.join("Preferences").join(format!("{}.plist", bundle_id)));
        candidates.push(
            library
                .join("Saved Application State")
                .join(format!("{}.savedState", bundle_id)),
        );
        candidates.push(library.join("Containers").join(bundle_id));
        candidates.push(library.join("HTTPStorages").join(bundle_id));
        candidates.push(library.join("WebKit").join(bundle_id));
        candidates.push(library.join("Logs").join(bundle_id));
    }

    for candidate in &candidates {
        if candidate.exists() {
            let path_str = candidate.to_string_lossy().to_string();
            if is_safe_to_delete(&path_str) && !paths.contains(&path_str) {
                let size = get_path_size(candidate);
                paths.push(path_str);
                total_size += size;
            }
        }
    }

    (paths, total_size)
}

/// Completely uninstalls an application bundle and removes all its leftovers
pub fn uninstall_app(app_path: &str, leftover_paths: &[String]) -> Result<(), String> {
    let app = Path::new(app_path);
    if app.extension().map(|e| e != "app").unwrap_or(true) {
        return Err(format!(
            "Safety guard: Refusing to uninstall non-.app path: {}",
            app_path
        ));
    }

    // 1. Permanently delete the .app bundle
    delete_path(app_path, false)?;

    // 2. Remove associated leftover paths (best-effort, collect failures)
    let mut failed_leftovers: Vec<String> = Vec::new();
    for p in leftover_paths {
        if let Err(e) = delete_path(p, false) {
            failed_leftovers.push(format!("{}: {}", p, e));
        }
    }

    if !failed_leftovers.is_empty() {
        return Err(format!(
            "App bundle removed, but {} leftover(s) could not be deleted: {}",
            failed_leftovers.len(),
            failed_leftovers
                .into_iter()
                .take(2)
                .collect::<Vec<_>>()
                .join("; ")
        ));
    }

    Ok(())
}

/// Pearcleaner / CleanMyMac "App Reset": removes app caches, preferences & support data
/// while keeping the `.app` bundle installed.
pub fn reset_app(leftover_paths: &[String]) -> Result<u64, String> {
    let mut reclaimed: u64 = 0;
    let mut failed: Vec<String> = Vec::new();

    for p in leftover_paths {
        let before = get_path_size(p);
        match delete_path(p, false) {
            Ok(_) => {
                let after = get_path_size(p);
                reclaimed += before.saturating_sub(after);
            }
            Err(e) => {
                failed.push(format!("{}: {}", p, e));
            }
        }
    }

    if !failed.is_empty() {
        return Err(format!(
            "Reset completed with {} skipped item(s): {}",
            failed.len(),
            failed.into_iter().take(2).collect::<Vec<_>>().join("; ")
        ));
    }

    Ok(reclaimed)
}

/// Collect lowercase bundle IDs and app names for all installed apps across system & user dirs
fn collect_installed_app_signatures() -> HashSet<String> {
    let mut sigs: HashSet<String> = HashSet::new();
    let mut search_dirs = vec![
        PathBuf::from("/Applications"),
        PathBuf::from("/System/Applications"),
        PathBuf::from("/System/Applications/Utilities"),
    ];
    if let Some(home) = dirs::home_dir() {
        search_dirs.push(home.join("Applications"));
    }

    for dir in search_dirs {
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() && path.extension().map(|e| e == "app").unwrap_or(false) {
                    if let Some(stem) = path.file_stem() {
                        let s = stem.to_string_lossy().to_lowercase();
                        sigs.insert(s.clone());
                        sigs.insert(s.replace(' ', ""));
                    }
                    let plist = path.join("Contents/Info.plist");
                    if let Some(xml) = read_plist_as_xml(&plist) {
                        if let Some(bid) = extract_plist_string_from_xml(&xml, "CFBundleIdentifier")
                        {
                            sigs.insert(bid.to_lowercase());
                            // Also keep the last segment (e.g. "slack" from "com.tinyspeck.slack")
                            if let Some(last) = bid.split('.').next_back() {
                                if last.len() >= 4 {
                                    sigs.insert(last.to_lowercase());
                                }
                            }
                        }
                        if let Some(name) =
                            extract_plist_string_from_xml(&xml, "CFBundleDisplayName")
                                .or_else(|| extract_plist_string_from_xml(&xml, "CFBundleName"))
                        {
                            sigs.insert(name.to_lowercase());
                        }
                    }
                }
            }
        }
    }

    sigs
}

/// Pearcleaner-style Orphaned Leftovers Finder:
/// Finds reverse-DNS (`com.*`, `org.*`, `io.*`, `net.*`, `app.*`) folders & plists in ~/Library
/// that belong to apps no longer installed on this Mac.
pub fn scan_orphaned_leftovers() -> ScanSummary {
    let home = match dirs::home_dir() {
        Some(h) => h,
        None => return empty_summary(),
    };

    let installed = collect_installed_app_signatures();
    let library = home.join("Library");

    // Never flag Apple, system, or developer runtime folders as orphans
    let safe_prefixes = [
        "com.apple.",
        "group.com.apple.",
        "apple",
        "icloud",
        "cloudkit",
        "crashreporter",
        "mobile",
        "syncservices",
        "knowledge",
        "addressbook",
        "callhistory",
        "dock",
        "finder",
        "safari",
        "mail",
        "messages",
        "siri",
        "spotlight",
        "system",
        "webkit",
        "homebrew",
        "cocoapods",
        "pnpm",
        "pip",
        "yarn",
        "go-build",
        "jetbrains",
        "com.cekcok.",
    ];

    let scan_locations: Vec<(PathBuf, &str)> = vec![
        (library.join("Application Support"), "Orphaned App Support"),
        (library.join("Caches"), "Orphaned Caches"),
        (library.join("Saved Application State"), "Orphaned Saved State"),
        (library.join("Containers"), "Orphaned Containers"),
        (library.join("HTTPStorages"), "Orphaned HTTP Storages"),
    ];

    let mut candidate_entries: Vec<(PathBuf, String, &'static str)> = Vec::new();
    for (dir, category) in scan_locations {
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                let name = entry.file_name().to_string_lossy().to_string();
                let lower = name.to_lowercase();

                if lower.starts_with('.') {
                    continue;
                }

                // Only evaluate reverse-DNS identifiers (very high confidence, avoids flagging generic dirs like "Fonts")
                let is_rdns = lower.starts_with("com.")
                    || lower.starts_with("org.")
                    || lower.starts_with("io.")
                    || lower.starts_with("net.")
                    || lower.starts_with("app.")
                    || lower.starts_with("dev.")
                    || lower.starts_with("co.");

                if !is_rdns {
                    continue;
                }

                if safe_prefixes.iter().any(|p| lower.starts_with(p)) {
                    continue;
                }

                // Normalize suffix like `.savedState` or `.plist`
                let base_id = lower
                    .trim_end_matches(".savedstate")
                    .trim_end_matches(".plist");

                let last_segment = base_id.split('.').next_back().unwrap_or(base_id);

                // Check if matches any installed app bundle ID or name
                let is_installed = installed.contains(base_id)
                    || (last_segment.len() >= 4 && installed.contains(last_segment))
                    || installed
                        .iter()
                        .any(|sig| sig.len() >= 5 && (base_id.contains(sig) || sig.contains(base_id)));

                if !is_installed {
                    candidate_entries.push((path, name, category));
                }
            }
        }
    }

    let items: Vec<CleanItem> = candidate_entries
        .into_par_iter()
        .filter_map(|(path, name, category)| {
            let path_str = path.to_string_lossy().to_string();
            if !is_safe_to_delete(&path_str) {
                return None;
            }
            let size = get_path_size(&path);
            if size < 100_000 {
                // Only surface meaningful orphans >= 100 KB
                return None;
            }
            Some(CleanItem {
                id: format!("orphan-{}", path_str),
                title: name.clone(),
                category: category.to_string(),
                path: path_str,
                size_bytes: size,
                is_safe_to_delete: true,
                description: format!(
                    "No matching installed app found for {} ({})",
                    name, category
                ),
                icon: Some("package".to_string()),
            })
        })
        .collect();

    build_summary(items)
}
