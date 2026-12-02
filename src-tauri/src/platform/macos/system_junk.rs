use crate::core::fs_utils::{get_path_size, is_safe_to_delete};
use crate::core::scan_summary::{build_summary, empty_summary};
use crate::models::{CleanItem, ScanSummary};
use rayon::prelude::*;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

const DEDICATED_CACHE_FOLDERS: &[&str] = &[
    "com.apple.QuickLook.thumbnailcache",
    "com.apple.Safari",
    "Google",
    "BraveSoftware",
    "Firefox",
    "Microsoft Edge",
    "company.thebrowser.Browser",
    "CloudKit",
    "Homebrew",
    "CocoaPods",
    "pnpm",
    "pip",
    "Yarn",
    "JetBrains",
    "go-build",
    "ms-playwright",
    "Cypress",
    "electron",
    "com.spotify.client",
    "com.tinyspeck.slackmacgap",
    "com.hnc.Discord",
    "us.zoom.xos",
];

struct StaticSystemTarget {
    id: &'static str,
    rel_path: &'static str,
    title: &'static str,
    category: &'static str,
    description: &'static str,
    icon: &'static str,
    min_bytes: u64,
}

const STATIC_SYSTEM_TARGETS: &[StaticSystemTarget] = &[
    StaticSystemTarget {
        id: "browser-cache-chrome",
        rel_path: "Library/Caches/Google/Chrome",
        title: "Google Chrome Cache",
        category: "Browser Caches",
        description: "Cached images, scripts, and web assets for Google Chrome",
        icon: "globe",
        min_bytes: 1024 * 512,
    },
    StaticSystemTarget {
        id: "browser-cache-arc",
        rel_path: "Library/Caches/company.thebrowser.Browser",
        title: "Arc Browser Cache",
        category: "Browser Caches",
        description: "Temporary web cache and media assets for Arc Browser",
        icon: "globe",
        min_bytes: 1024 * 512,
    },
    StaticSystemTarget {
        id: "browser-cache-brave",
        rel_path: "Library/Caches/BraveSoftware/Brave-Browser",
        title: "Brave Browser Cache",
        category: "Browser Caches",
        description: "Cached web assets and code cache for Brave Browser",
        icon: "globe",
        min_bytes: 1024 * 512,
    },
    StaticSystemTarget {
        id: "browser-cache-edge",
        rel_path: "Library/Caches/Microsoft Edge",
        title: "Microsoft Edge Cache",
        category: "Browser Caches",
        description: "Cached web resources and page assets for Microsoft Edge",
        icon: "globe",
        min_bytes: 1024 * 512,
    },
    StaticSystemTarget {
        id: "browser-cache-firefox",
        rel_path: "Library/Caches/Firefox/Profiles",
        title: "Firefox Browser Cache",
        category: "Browser Caches",
        description: "Cached web content and thumbnails for Firefox profiles",
        icon: "globe",
        min_bytes: 1024 * 512,
    },
    StaticSystemTarget {
        id: "browser-cache-safari",
        rel_path: "Library/Caches/com.apple.Safari",
        title: "Safari Browser Cache",
        category: "Browser Caches",
        description: "Cached web assets and previews for Safari",
        icon: "globe",
        min_bytes: 1024 * 512,
    },
    StaticSystemTarget {
        id: "media-cache-spotify",
        rel_path: "Library/Caches/com.spotify.client",
        title: "Spotify Music Cache",
        category: "Communication & Media",
        description: "Cached streamed audio chunks and album artwork",
        icon: "music",
        min_bytes: 1024 * 1024,
    },
    StaticSystemTarget {
        id: "comm-cache-slack",
        rel_path: "Library/Application Support/Slack/Cache",
        title: "Slack Workspace Cache",
        category: "Communication & Media",
        description: "Cached message attachments, images, and Electron assets",
        icon: "message-square",
        min_bytes: 1024 * 1024,
    },
    StaticSystemTarget {
        id: "comm-cache-slack-sw",
        rel_path: "Library/Application Support/Slack/Service Worker/CacheStorage",
        title: "Slack Service Worker Cache",
        category: "Communication & Media",
        description: "Offline web worker assets stored by Slack",
        icon: "message-square",
        min_bytes: 1024 * 1024,
    },
    StaticSystemTarget {
        id: "comm-cache-discord",
        rel_path: "Library/Application Support/discord/Cache",
        title: "Discord Media Cache",
        category: "Communication & Media",
        description: "Cached images, GIFs, and channel embeds from Discord",
        icon: "message-square",
        min_bytes: 1024 * 1024,
    },
    StaticSystemTarget {
        id: "comm-cache-zoom",
        rel_path: "Library/Caches/us.zoom.xos",
        title: "Zoom Cache",
        category: "Communication & Media",
        description: "Temporary video meeting caches and update packages",
        icon: "video",
        min_bytes: 1024 * 512,
    },
    StaticSystemTarget {
        id: "apple-mail-cache",
        rel_path: "Library/Containers/com.apple.mail/Data/Library/Caches",
        title: "Apple Mail Cached Data",
        category: "User Application Caches",
        description: "Temporary offline attachments and mail database caches",
        icon: "mail",
        min_bytes: 1024 * 1024,
    },
    StaticSystemTarget {
        id: "quicklook-thumbnails",
        rel_path: "Library/Caches/com.apple.QuickLook.thumbnailcache",
        title: "QuickLook Thumbnail Cache",
        category: "User Application Caches",
        description: "Cached preview thumbnails for images and documents",
        icon: "image",
        min_bytes: 1024 * 1024,
    },
    StaticSystemTarget {
        id: "saved-app-state",
        rel_path: "Library/Saved Application State",
        title: "Saved Application Window States",
        category: "App State & Temp",
        description: "Cached window positions and session snapshots for closed apps",
        icon: "layers",
        min_bytes: 1024 * 512,
    },
    StaticSystemTarget {
        id: "cloudkit-cache",
        rel_path: "Library/Caches/CloudKit",
        title: "iCloud CloudKit Cache",
        category: "App State & Temp",
        description: "Temporary CloudKit sync cache (rebuilt automatically)",
        icon: "cloud",
        min_bytes: 1024 * 1024,
    },
    StaticSystemTarget {
        id: "crash-reporter-support",
        rel_path: "Library/Application Support/CrashReporter",
        title: "Application Crash Reporter Data",
        category: "App State & Temp",
        description: "Temporary crash reporter metadata and symbol caches",
        icon: "alert-circle",
        min_bytes: 1024 * 256,
    },
    StaticSystemTarget {
        id: "user-logs-all",
        rel_path: "Library/Logs",
        title: "User Logs & Diagnostics",
        category: "System Logs",
        description: "Application crash logs and debug traces in ~/Library/Logs",
        icon: "logs",
        min_bytes: 1,
    },
    StaticSystemTarget {
        id: "macos-trash-bin",
        rel_path: ".Trash",
        title: "Trash Bin",
        category: "Trash Bins",
        description: "Deleted files currently sitting in macOS Trash (emptying is permanent)",
        icon: "trash-2",
        min_bytes: 1,
    },
];

pub fn scan_system_junk() -> ScanSummary {
    let Some(home) = dirs::home_dir() else {
        return empty_summary();
    };

    let mut items: Vec<CleanItem> = Vec::new();

    // 1. Generic User Application Caches (~/Library/Caches)
    let user_caches = home.join("Library/Caches");
    if user_caches.exists() {
        if let Ok(entries) = fs::read_dir(&user_caches) {
            let dir_entries: Vec<_> = entries.flatten().collect();
            let cache_items: Vec<CleanItem> = dir_entries
                .into_par_iter()
                .filter_map(|entry| {
                    let path = entry.path();
                    let file_name = path
                        .file_name()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .to_string();

                    if file_name.starts_with('.')
                        || DEDICATED_CACHE_FOLDERS.contains(&file_name.as_str())
                    {
                        return None;
                    }

                    let size = get_path_size(&path);
                    if size > 1024 * 512 {
                        let path_str = path.to_string_lossy().to_string();
                        let safe = is_safe_to_delete(&path_str);
                        Some(CleanItem {
                            id: format!("user-cache-{}", file_name),
                            title: format!("Cache: {}", friendly_cache_name(&file_name)),
                            category: "User Application Caches".to_string(),
                            path: path_str,
                            size_bytes: size,
                            is_safe_to_delete: safe,
                            description: format!("Cached temporary data for {}", file_name),
                            icon: Some("app-cache".to_string()),
                        })
                    } else {
                        None
                    }
                })
                .collect();
            items.extend(cache_items);
        }
    }

    // 2. Static system, browser, communication, log, state & trash targets
    let static_items: Vec<CleanItem> = STATIC_SYSTEM_TARGETS
        .par_iter()
        .filter_map(|target| {
            let path = home.join(target.rel_path);
            if !path.exists() {
                return None;
            }
            let size = get_path_size(&path);
            if size >= target.min_bytes {
                let path_str = path.to_string_lossy().to_string();
                let is_permanent_trash = target.id == "macos-trash-bin";
                let safe = is_safe_to_delete(&path_str) && !is_permanent_trash;
                Some(CleanItem {
                    id: target.id.to_string(),
                    title: target.title.to_string(),
                    category: target.category.to_string(),
                    path: path_str,
                    size_bytes: size,
                    is_safe_to_delete: safe,
                    description: target.description.to_string(),
                    icon: Some(target.icon.to_string()),
                })
            } else {
                None
            }
        })
        .collect();
    items.extend(static_items);

    // 3. System-wide Diagnostic Reports (/Library/Logs/DiagnosticReports)
    let diag_reports = PathBuf::from("/Library/Logs/DiagnosticReports");
    if diag_reports.exists() {
        let size = get_path_size(&diag_reports);
        if size > 0 {
            items.push(CleanItem {
                id: "system-diag-reports".to_string(),
                title: "Diagnostic Reports & Crash Dumps".to_string(),
                category: "System Logs".to_string(),
                path: diag_reports.to_string_lossy().to_string(),
                size_bytes: size,
                is_safe_to_delete: true,
                description: "macOS system crash and spin dumps".to_string(),
                icon: Some("alert-circle".to_string()),
            });
        }
    }

    // 4. Old Disk Images & Installers in ~/Downloads
    items.extend(scan_old_installers(&home.join("Downloads")));

    let mut seen = HashSet::new();
    items.retain(|i| seen.insert(i.path.clone()));

    build_summary(items)
}

fn scan_old_installers(downloads_dir: &Path) -> Vec<CleanItem> {
    if !downloads_dir.exists() {
        return Vec::new();
    }

    let entries: Vec<_> = match fs::read_dir(downloads_dir) {
        Ok(rd) => rd.flatten().collect(),
        Err(_) => return Vec::new(),
    };

    entries
        .into_par_iter()
        .filter_map(|entry| {
            let path = entry.path();
            if !path.is_file() {
                return None;
            }
            let ext = path
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();

            if !matches!(ext.as_str(), "dmg" | "pkg" | "iso") {
                return None;
            }

            let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
            if size < 1024 * 1024 {
                return None;
            }

            let file_name = path
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .to_string();
            let path_str = path.to_string_lossy().to_string();
            if !is_safe_to_delete(&path_str) {
                return None;
            }

            Some(CleanItem {
                id: format!("installer-{}", path_str),
                title: format!("Installer: {}", file_name),
                category: "Old Installers".to_string(),
                path: path_str,
                size_bytes: size,
                is_safe_to_delete: false,
                description: format!(
                    "Downloaded .{} installer package in ~/Downloads (review before removing)",
                    ext
                ),
                icon: Some("disc".to_string()),
            })
        })
        .collect()
}

fn friendly_cache_name(folder_name: &str) -> String {
    if folder_name.starts_with("com.google.") {
        return "Google Services".to_string();
    }
    if folder_name.starts_with("com.microsoft.VSCode") {
        return "Visual Studio Code".to_string();
    }
    if folder_name.starts_with("com.docker.") {
        return "Docker Desktop".to_string();
    }
    if let Some(rest) = folder_name.strip_prefix("com.apple.") {
        return format!("Apple {}", rest.replace('.', " "));
    }
    if let Some(stripped) = folder_name
        .strip_prefix("com.")
        .or_else(|| folder_name.strip_prefix("org."))
    {
        return stripped.replace('.', " ");
    }
    folder_name.to_string()
}
