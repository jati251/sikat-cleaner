use crate::cleaner::disk_util::{get_path_size, is_safe_to_delete};
use crate::cleaner::system_junk::{build_summary, empty_summary};
use crate::models::{CleanItem, ScanSummary};
use rayon::prelude::*;
use std::fs;
use std::path::PathBuf;

struct PrivacyTarget {
    id: &'static str,
    rel_path: &'static str,
    title: &'static str,
    category: &'static str,
    description: &'static str,
}

const STATIC_PRIVACY_TARGETS: &[PrivacyTarget] = &[
    // Google Chrome
    PrivacyTarget {
        id: "privacy-chrome-history",
        rel_path: "Library/Application Support/Google/Chrome/Default/History",
        title: "Chrome Browsing & Download History",
        category: "Google Chrome",
        description: "SQLite database of visited URLs and downloaded file records",
    },
    PrivacyTarget {
        id: "privacy-chrome-visited",
        rel_path: "Library/Application Support/Google/Chrome/Default/Visited Links",
        title: "Chrome Visited Links",
        category: "Google Chrome",
        description: "Cached visited-link styling index in Chrome",
    },
    PrivacyTarget {
        id: "privacy-chrome-topsites",
        rel_path: "Library/Application Support/Google/Chrome/Default/Top Sites",
        title: "Chrome Top Sites & Thumbnails",
        category: "Google Chrome",
        description: "Frequently visited websites and page thumbnails",
    },
    PrivacyTarget {
        id: "privacy-chrome-cookies",
        rel_path: "Library/Application Support/Google/Chrome/Default/Cookies",
        title: "Chrome Site Cookies",
        category: "Google Chrome",
        description: "Stored website session cookies and tracking tokens (will sign out sites)",
    },
    // Arc Browser
    PrivacyTarget {
        id: "privacy-arc-history",
        rel_path: "Library/Application Support/Arc/User Data/Default/History",
        title: "Arc Browsing & Download History",
        category: "Arc Browser",
        description: "Visited URLs and download history database in Arc",
    },
    PrivacyTarget {
        id: "privacy-arc-visited",
        rel_path: "Library/Application Support/Arc/User Data/Default/Visited Links",
        title: "Arc Visited Links",
        category: "Arc Browser",
        description: "Visited link history index in Arc Browser",
    },
    PrivacyTarget {
        id: "privacy-arc-cookies",
        rel_path: "Library/Application Support/Arc/User Data/Default/Cookies",
        title: "Arc Site Cookies",
        category: "Arc Browser",
        description: "Stored website cookies in Arc (will sign out sites)",
    },
    // Brave Browser
    PrivacyTarget {
        id: "privacy-brave-history",
        rel_path: "Library/Application Support/BraveSoftware/Brave-Browser/Default/History",
        title: "Brave Browsing & Download History",
        category: "Brave Browser",
        description: "Visited URLs and download history in Brave",
    },
    PrivacyTarget {
        id: "privacy-brave-visited",
        rel_path: "Library/Application Support/BraveSoftware/Brave-Browser/Default/Visited Links",
        title: "Brave Visited Links",
        category: "Brave Browser",
        description: "Visited link index in Brave Browser",
    },
    // Microsoft Edge
    PrivacyTarget {
        id: "privacy-edge-history",
        rel_path: "Library/Application Support/Microsoft Edge/Default/History",
        title: "Edge Browsing & Download History",
        category: "Microsoft Edge",
        description: "Visited URLs and download records in Microsoft Edge",
    },
    PrivacyTarget {
        id: "privacy-edge-visited",
        rel_path: "Library/Application Support/Microsoft Edge/Default/Visited Links",
        title: "Edge Visited Links",
        category: "Microsoft Edge",
        description: "Visited link index in Microsoft Edge",
    },
    // Safari (requires Full Disk Access on macOS)
    PrivacyTarget {
        id: "privacy-safari-history",
        rel_path: "Library/Safari/History.db",
        title: "Safari Browsing History",
        category: "Safari",
        description: "Safari visited pages and history database",
    },
    PrivacyTarget {
        id: "privacy-safari-recent-tabs",
        rel_path: "Library/Safari/RecentlyClosedTabs.plist",
        title: "Safari Recently Closed Tabs",
        category: "Safari",
        description: "List of recently closed tabs stored by Safari",
    },
    PrivacyTarget {
        id: "privacy-safari-downloads",
        rel_path: "Library/Safari/Downloads.plist",
        title: "Safari Downloads List",
        category: "Safari",
        description: "Record of files downloaded through Safari (files themselves remain safe)",
    },
    PrivacyTarget {
        id: "privacy-safari-localstorage",
        rel_path: "Library/Safari/LocalStorage",
        title: "Safari Website Local Storage",
        category: "Safari",
        description: "Locally stored website data and tracking storage for Safari",
    },
    // macOS Recent Traces
    PrivacyTarget {
        id: "privacy-macos-recent-items",
        rel_path: "Library/Application Support/com.apple.sharedfilelist",
        title: "macOS Recent Documents & Apps Lists",
        category: "macOS Traces",
        description: "Shared Finder/App recent document & server history lists",
    },
    PrivacyTarget {
        id: "privacy-macos-http-storages",
        rel_path: "Library/HTTPStorages",
        title: "macOS App HTTP Cookie & Session Storages",
        category: "macOS Traces",
        description: "Cached HTTP cookies and HSTS states stored by macOS apps",
    },
];

pub fn scan_privacy_traces() -> ScanSummary {
    let home = match dirs::home_dir() {
        Some(h) => h,
        None => return empty_summary(),
    };

    let mut items: Vec<CleanItem> = STATIC_PRIVACY_TARGETS
        .par_iter()
        .filter_map(|target| {
            let path = home.join(target.rel_path);
            if !path.exists() {
                return None;
            }
            let size = get_path_size(&path);
            if size == 0 {
                return None;
            }
            let path_str = path.to_string_lossy().to_string();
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

    // Also scan Firefox profiles dynamically
    let ff_profiles = home.join("Library/Application Support/Firefox/Profiles");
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
