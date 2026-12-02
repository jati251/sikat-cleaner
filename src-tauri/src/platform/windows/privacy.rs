use crate::core::fs_utils::{get_path_size, is_safe_to_delete};
use crate::core::scan_summary::{build_summary, empty_summary};
use crate::models::{CleanItem, ScanSummary};
use rayon::prelude::*;
use std::fs;
use std::path::PathBuf;

struct WinPrivacyTarget {
    id: &'static str,
    path: PathBuf,
    title: &'static str,
    category: &'static str,
    description: &'static str,
}

pub fn scan_privacy_traces() -> ScanSummary {
    let Some(home) = dirs::home_dir() else {
        return empty_summary();
    };
    let local = dirs::data_local_dir().unwrap_or_else(|| home.join("AppData\\Local"));
    let roaming = dirs::config_dir().unwrap_or_else(|| home.join("AppData\\Roaming"));

    let targets = vec![
        // Google Chrome
        WinPrivacyTarget {
            id: "privacy-chrome-history",
            path: local.join("Google\\Chrome\\User Data\\Default\\History"),
            title: "Chrome Browsing & Download History",
            category: "Google Chrome",
            description: "SQLite database of visited URLs and downloaded file records",
        },
        WinPrivacyTarget {
            id: "privacy-chrome-visited",
            path: local.join("Google\\Chrome\\User Data\\Default\\Visited Links"),
            title: "Chrome Visited Links",
            category: "Google Chrome",
            description: "Cached visited-link styling index in Chrome",
        },
        WinPrivacyTarget {
            id: "privacy-chrome-topsites",
            path: local.join("Google\\Chrome\\User Data\\Default\\Top Sites"),
            title: "Chrome Top Sites & Thumbnails",
            category: "Google Chrome",
            description: "Frequently visited websites and page thumbnails",
        },
        WinPrivacyTarget {
            id: "privacy-chrome-cookies",
            path: local.join("Google\\Chrome\\User Data\\Default\\Network\\Cookies"),
            title: "Chrome Site Cookies",
            category: "Google Chrome",
            description: "Stored website session cookies and tracking tokens (will sign out sites)",
        },
        // Microsoft Edge
        WinPrivacyTarget {
            id: "privacy-edge-history",
            path: local.join("Microsoft\\Edge\\User Data\\Default\\History"),
            title: "Edge Browsing & Download History",
            category: "Microsoft Edge",
            description: "Visited URLs and download records in Microsoft Edge",
        },
        WinPrivacyTarget {
            id: "privacy-edge-visited",
            path: local.join("Microsoft\\Edge\\User Data\\Default\\Visited Links"),
            title: "Edge Visited Links",
            category: "Microsoft Edge",
            description: "Visited link index in Microsoft Edge",
        },
        WinPrivacyTarget {
            id: "privacy-edge-cookies",
            path: local.join("Microsoft\\Edge\\User Data\\Default\\Network\\Cookies"),
            title: "Edge Site Cookies",
            category: "Microsoft Edge",
            description: "Stored website cookies in Microsoft Edge (will sign out sites)",
        },
        // Brave Browser
        WinPrivacyTarget {
            id: "privacy-brave-history",
            path: local.join("BraveSoftware\\Brave-Browser\\User Data\\Default\\History"),
            title: "Brave Browsing & Download History",
            category: "Brave Browser",
            description: "Visited URLs and download history in Brave",
        },
        WinPrivacyTarget {
            id: "privacy-brave-visited",
            path: local.join("BraveSoftware\\Brave-Browser\\User Data\\Default\\Visited Links"),
            title: "Brave Visited Links",
            category: "Brave Browser",
            description: "Visited link index in Brave Browser",
        },
        // Windows Recent Items & Jump Lists
        WinPrivacyTarget {
            id: "privacy-win-recent",
            path: roaming.join("Microsoft\\Windows\\Recent"),
            title: "Windows Recent Files & Folders History",
            category: "System Traces",
            description: "File Explorer Quick Access recent file shortcut records",
        },
        WinPrivacyTarget {
            id: "privacy-win-jumplists",
            path: roaming.join("Microsoft\\Windows\\Recent\\AutomaticDestinations"),
            title: "Windows Taskbar Jump Lists",
            category: "System Traces",
            description: "Automatically tracked per-app recent documents on the Windows Taskbar",
        },
    ];

    let mut items: Vec<CleanItem> = targets
        .into_par_iter()
        .filter_map(|target| {
            if !target.path.exists() {
                return None;
            }
            let size = get_path_size(&target.path);
            if size == 0 {
                return None;
            }
            let path_str = target.path.to_string_lossy().to_string();
            if !is_safe_to_delete(&path_str) {
                return None;
            }
            Some(CleanItem {
                id: target.id.to_string(),
                title: target.title.to_string(),
                category: target.category.to_string(),
                path: path_str,
                size_bytes: size,
                is_safe_to_delete: true,
                description: target.description.to_string(),
                icon: Some("shield".to_string()),
            })
        })
        .collect();

    // Firefox profiles dynamically (%APPDATA%\Mozilla\Firefox\Profiles)
    let ff_profiles = roaming.join("Mozilla\\Firefox\\Profiles");
    if ff_profiles.exists() {
        if let Ok(entries) = fs::read_dir(&ff_profiles) {
            for entry in entries.flatten() {
                let profile_path = entry.path();
                if !profile_path.is_dir() {
                    continue;
                }
                let profile_name = profile_path
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_string();

                let candidates: Vec<(PathBuf, &str, &str)> = vec![
                    (
                        profile_path.join("cookies.sqlite"),
                        "Firefox Cookies",
                        "Stored site cookies in Firefox profile",
                    ),
                    (
                        profile_path.join("formhistory.sqlite"),
                        "Firefox Form Autofill History",
                        "Saved search and form autofill entries in Firefox",
                    ),
                ];

                for (p, title, desc) in candidates {
                    if p.exists() {
                        let size = get_path_size(&p);
                        if size > 0 {
                            let path_str = p.to_string_lossy().to_string();
                            if is_safe_to_delete(&path_str) {
                                items.push(CleanItem {
                                    id: format!("privacy-ff-{}-{}", profile_name, title),
                                    title: format!("{} ({})", title, profile_name),
                                    category: "Firefox".to_string(),
                                    path: path_str,
                                    size_bytes: size,
                                    is_safe_to_delete: true,
                                    description: desc.to_string(),
                                    icon: Some("shield".to_string()),
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    build_summary(items)
}
