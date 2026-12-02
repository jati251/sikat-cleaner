use crate::core::fs_utils::{get_path_size, is_safe_to_delete};
use crate::models::CleanItem;
use rayon::prelude::*;
use std::fs;
use std::path::{Path, PathBuf};

struct WinDevTarget {
    id: &'static str,
    path: PathBuf,
    title: &'static str,
    category: &'static str,
    description: &'static str,
    icon: &'static str,
    review_required: bool,
}

pub fn scan_os_dev_junk(home: &Path) -> Vec<CleanItem> {
    let local = dirs::data_local_dir().unwrap_or_else(|| home.join("AppData\\Local"));
    let roaming = dirs::config_dir().unwrap_or_else(|| home.join("AppData\\Roaming"));

    let mut items = Vec::new();

    // 1. JetBrains IDE Caches (%LOCALAPPDATA%\JetBrains\*)
    let jetbrains_dir = local.join("JetBrains");
    if jetbrains_dir.exists() {
        if let Ok(entries) = fs::read_dir(&jetbrains_dir) {
            let dir_entries: Vec<_> = entries.flatten().collect();
            let jb_items: Vec<CleanItem> = dir_entries
                .into_par_iter()
                .filter_map(|entry| {
                    let path = entry.path();
                    if !path.is_dir() {
                        return None;
                    }
                    let name = path.file_name()?.to_string_lossy().to_string();
                    if name.starts_with('.') {
                        return None;
                    }
                    let caches_sub = path.join("caches");
                    let target_path = if caches_sub.exists() { caches_sub } else { path };
                    let size = get_path_size(&target_path);
                    if size > 1024 * 1024 {
                        let path_str = target_path.to_string_lossy().to_string();
                        Some(CleanItem {
                            id: format!("jetbrains-{}", name),
                            title: format!("JetBrains Cache: {}", name),
                            category: "IDE & Editor Caches".to_string(),
                            path: path_str,
                            size_bytes: size,
                            is_safe_to_delete: true,
                            description: "IDE indexes and caches (safely rebuilt on next launch)"
                                .to_string(),
                            icon: Some("code-2".to_string()),
                        })
                    } else {
                        None
                    }
                })
                .collect();
            items.extend(jb_items);
        }
    }

    let targets = vec![
        // Package Managers on Windows
        WinDevTarget {
            id: "npm-local-cache",
            path: local.join("npm-cache"),
            title: "NPM Windows Cache",
            category: "Package Managers",
            description: "Cached npm package tarballs in AppData\\Local\\npm-cache",
            icon: "layers",
            review_required: false,
        },
        WinDevTarget {
            id: "pnpm-cache",
            path: local.join("pnpm-cache"),
            title: "PNPM Global Cache",
            category: "Package Managers",
            description: "Cached downloaded package tarballs for pnpm",
            icon: "layers",
            review_required: false,
        },
        WinDevTarget {
            id: "pnpm-store",
            path: local.join("pnpm\\store"),
            title: "PNPM Content-Addressable Store",
            category: "Package Managers",
            description: "Shared hard-linked pnpm package store in AppData\\Local\\pnpm\\store",
            icon: "layers",
            review_required: true,
        },
        WinDevTarget {
            id: "yarn-win-cache",
            path: local.join("Yarn\\Cache"),
            title: "Yarn Windows Cache",
            category: "Package Managers",
            description: "Cached Yarn tarballs in AppData\\Local\\Yarn\\Cache",
            icon: "layers",
            review_required: false,
        },
        WinDevTarget {
            id: "pip-cache",
            path: local.join("pip\\Cache"),
            title: "Python Pip Cache",
            category: "Package Managers",
            description: "Cached wheels and tarballs in AppData\\Local\\pip\\Cache",
            icon: "terminal",
            review_required: false,
        },
        WinDevTarget {
            id: "uv-local-cache",
            path: local.join("uv\\cache"),
            title: "Python UV Windows Cache",
            category: "Package Managers",
            description: "Cached wheels and environments in AppData\\Local\\uv\\cache",
            icon: "terminal",
            review_required: false,
        },
        WinDevTarget {
            id: "go-build-cache",
            path: local.join("go-build"),
            title: "Go Build Cache",
            category: "Package Managers",
            description: "Compiled Go build artifacts in AppData\\Local\\go-build",
            icon: "code-2",
            review_required: false,
        },
        WinDevTarget {
            id: "nuget-v3-cache",
            path: local.join("NuGet\\v3-cache"),
            title: "NuGet HTTP v3 Cache",
            category: "Package Managers",
            description: "Cached NuGet package metadata in AppData\\Local\\NuGet\\v3-cache",
            icon: "package",
            review_required: false,
        },
        WinDevTarget {
            id: "scoop-cache",
            path: home.join("scoop\\cache"),
            title: "Scoop Download Cache",
            category: "Package Managers",
            description: "Cached installer archives downloaded by Scoop",
            icon: "package",
            review_required: false,
        },
        WinDevTarget {
            id: "winget-temp",
            path: local.join("Packages\\Microsoft.DesktopAppInstaller_8wekyb3d8bbwe\\TempState"),
            title: "Winget Download Temp Cache",
            category: "Package Managers",
            description: "Temporary installer packages cached by Windows Package Manager (winget)",
            icon: "package",
            review_required: false,
        },
        // IDE & Editor Caches
        WinDevTarget {
            id: "vscode-cached-data",
            path: roaming.join("Code\\CachedData"),
            title: "VS Code V8 Cached Data",
            category: "IDE & Editor Caches",
            description: "Compiled JS bytecode caches for previous VS Code builds",
            icon: "code-2",
            review_required: false,
        },
        WinDevTarget {
            id: "vscode-cache",
            path: roaming.join("Code\\Cache"),
            title: "VS Code WebView Cache",
            category: "IDE & Editor Caches",
            description: "Temporary Chromium/Electron cache for VS Code",
            icon: "code-2",
            review_required: false,
        },
        WinDevTarget {
            id: "vscode-cached-vsix",
            path: roaming.join("Code\\CachedExtensionVSIXs"),
            title: "VS Code Extension VSIX Cache",
            category: "IDE & Editor Caches",
            description: "Old downloaded extension installers kept by VS Code",
            icon: "code-2",
            review_required: false,
        },
        WinDevTarget {
            id: "cursor-cache",
            path: roaming.join("Cursor\\Cache"),
            title: "Cursor Editor Cache",
            category: "IDE & Editor Caches",
            description: "Temporary Electron & WebView caches for Cursor",
            icon: "code-2",
            review_required: false,
        },
        WinDevTarget {
            id: "cursor-cached-data",
            path: roaming.join("Cursor\\CachedData"),
            title: "Cursor V8 Cached Data",
            category: "IDE & Editor Caches",
            description: "Compiled JS bytecode caches for previous Cursor versions",
            icon: "code-2",
            review_required: false,
        },
        // Containers & Runtimes
        WinDevTarget {
            id: "playwright-browsers",
            path: local.join("ms-playwright"),
            title: "Playwright Browser Binaries",
            category: "Containers & Runtimes",
            description: "Downloaded Chromium/Firefox/WebKit binaries for Playwright",
            icon: "globe",
            review_required: false,
        },
        WinDevTarget {
            id: "cypress-cache",
            path: local.join("Cypress\\Cache"),
            title: "Cypress Test Runner Cache",
            category: "Containers & Runtimes",
            description: "Cached Cypress binary versions in AppData\\Local\\Cypress\\Cache",
            icon: "terminal",
            review_required: false,
        },
        WinDevTarget {
            id: "electron-cache",
            path: local.join("electron\\Cache"),
            title: "Electron Binary Download Cache",
            category: "Containers & Runtimes",
            description: "Cached Electron framework zips used during local builds",
            icon: "layers",
            review_required: false,
        },
        // Mobile & Android SDK
        WinDevTarget {
            id: "android-system-images",
            path: local.join("Android\\Sdk\\system-images"),
            title: "Android Emulator System Images",
            category: "Mobile & SDKs",
            description: "Heavy AVD OS images (review before removing if you use Android Emulator)",
            icon: "smartphone",
            review_required: true,
        },
        WinDevTarget {
            id: "android-ndk",
            path: local.join("Android\\Sdk\\ndk"),
            title: "Android NDK Toolchains",
            category: "Mobile & SDKs",
            description: "Native C/C++ Android NDK bundles (review before removing)",
            icon: "smartphone",
            review_required: true,
        },
    ];

    let static_items: Vec<CleanItem> = targets
        .into_par_iter()
        .filter_map(|target| {
            if !target.path.exists() {
                return None;
            }
            let size = get_path_size(&target.path);
            if size > 1024 * 1024 {
                let path_str = target.path.to_string_lossy().to_string();
                let safe = is_safe_to_delete(&path_str) && !target.review_required;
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
    items
}
