use crate::core::fs_utils::{get_path_size, is_safe_to_delete};
use crate::models::CleanItem;
use rayon::prelude::*;
use std::fs;
use std::path::Path;

struct MacDevTarget {
    id: &'static str,
    rel_path: &'static str,
    title: &'static str,
    category: &'static str,
    description: &'static str,
    icon: &'static str,
    review_required: bool,
}

const MACOS_DEV_TARGETS: &[MacDevTarget] = &[
    // Xcode Junk
    MacDevTarget {
        id: "xcode-device-support",
        rel_path: "Library/Developer/Xcode/iOS DeviceSupport",
        title: "iOS Device Support Symbols",
        category: "Xcode Junk",
        description: "Symbol files for previously connected physical iOS devices",
        icon: "smartphone",
        review_required: false,
    },
    MacDevTarget {
        id: "xcode-watchos-support",
        rel_path: "Library/Developer/Xcode/watchOS DeviceSupport",
        title: "watchOS Device Support Symbols",
        category: "Xcode Junk",
        description: "Debug symbol files for connected Apple Watch devices",
        icon: "smartphone",
        review_required: false,
    },
    MacDevTarget {
        id: "xcode-tvos-support",
        rel_path: "Library/Developer/Xcode/tvOS DeviceSupport",
        title: "tvOS Device Support Symbols",
        category: "Xcode Junk",
        description: "Debug symbol files for connected Apple TV devices",
        icon: "monitor",
        review_required: false,
    },
    MacDevTarget {
        id: "xcode-simulator-cache",
        rel_path: "Library/Developer/CoreSimulator/Caches",
        title: "iOS Simulator Caches",
        category: "Xcode Junk",
        description: "Runtime caches and runtime assets for iOS simulators",
        icon: "monitor",
        review_required: false,
    },
    MacDevTarget {
        id: "xcode-archives",
        rel_path: "Library/Developer/Xcode/Archives",
        title: "Xcode Build Archives",
        category: "Xcode Junk",
        description: "Historical .xcarchive app release builds created by Xcode",
        icon: "archive",
        review_required: true,
    },
    MacDevTarget {
        id: "xcode-swiftui-previews",
        rel_path: "Library/Developer/Xcode/UserData/Previews/Simulator Devices",
        title: "SwiftUI Preview Simulators",
        category: "Xcode Junk",
        description: "Temporary simulator sandboxes used by Xcode SwiftUI Previews",
        icon: "monitor",
        review_required: false,
    },
    // macOS Package Managers
    MacDevTarget {
        id: "cocoapods-cache",
        rel_path: "Library/Caches/CocoaPods",
        title: "CocoaPods Cache",
        category: "Package Managers",
        description: "Cached downloaded podspecs and git repository clones",
        icon: "package",
        review_required: false,
    },
    MacDevTarget {
        id: "homebrew-cache",
        rel_path: "Library/Caches/Homebrew",
        title: "Homebrew Download Cache",
        category: "Package Managers",
        description: "Cached bottle downloads and git repositories in Homebrew",
        icon: "beer",
        review_required: false,
    },
    MacDevTarget {
        id: "pnpm-cache",
        rel_path: "Library/Caches/pnpm",
        title: "PNPM Global Cache",
        category: "Package Managers",
        description: "Cached downloaded package tarballs for pnpm",
        icon: "layers",
        review_required: false,
    },
    MacDevTarget {
        id: "pnpm-store",
        rel_path: "Library/pnpm/store",
        title: "PNPM Content-Addressable Store",
        category: "Package Managers",
        description: "Shared hard-linked pnpm package store in ~/Library/pnpm/store",
        icon: "layers",
        review_required: true,
    },
    MacDevTarget {
        id: "yarn-library-cache",
        rel_path: "Library/Caches/Yarn",
        title: "Yarn macOS Cache",
        category: "Package Managers",
        description: "Cached Yarn tarballs in ~/Library/Caches/Yarn",
        icon: "layers",
        review_required: false,
    },
    MacDevTarget {
        id: "pip-cache",
        rel_path: "Library/Caches/pip",
        title: "Python Pip Cache",
        category: "Package Managers",
        description: "Cached wheels and tarballs in ~/Library/Caches/pip",
        icon: "terminal",
        review_required: false,
    },
    MacDevTarget {
        id: "go-build-cache",
        rel_path: "Library/Caches/go-build",
        title: "Go Build Cache",
        category: "Package Managers",
        description: "Compiled Go build artifacts in ~/Library/Caches/go-build",
        icon: "code-2",
        review_required: false,
    },
    // IDE & Editor Caches
    MacDevTarget {
        id: "vscode-cached-data",
        rel_path: "Library/Application Support/Code/CachedData",
        title: "VS Code V8 Cached Data",
        category: "IDE & Editor Caches",
        description: "Compiled JS bytecode caches for previous VS Code builds",
        icon: "code-2",
        review_required: false,
    },
    MacDevTarget {
        id: "vscode-cache",
        rel_path: "Library/Application Support/Code/Cache",
        title: "VS Code WebView Cache",
        category: "IDE & Editor Caches",
        description: "Temporary Chromium/Electron cache for VS Code",
        icon: "code-2",
        review_required: false,
    },
    MacDevTarget {
        id: "vscode-cached-vsix",
        rel_path: "Library/Application Support/Code/CachedExtensionVSIXs",
        title: "VS Code Extension VSIX Cache",
        category: "IDE & Editor Caches",
        description: "Old downloaded extension installers kept by VS Code",
        icon: "code-2",
        review_required: false,
    },
    MacDevTarget {
        id: "cursor-cache",
        rel_path: "Library/Application Support/Cursor/Cache",
        title: "Cursor Editor Cache",
        category: "IDE & Editor Caches",
        description: "Temporary Electron & WebView caches for Cursor",
        icon: "code-2",
        review_required: false,
    },
    MacDevTarget {
        id: "cursor-cached-data",
        rel_path: "Library/Application Support/Cursor/CachedData",
        title: "Cursor V8 Cached Data",
        category: "IDE & Editor Caches",
        description: "Compiled JS bytecode caches for previous Cursor versions",
        icon: "code-2",
        review_required: false,
    },
    MacDevTarget {
        id: "gitkraken-shipit-cache",
        rel_path: "Library/Caches/com.axosoft.gitkraken.ShipIt",
        title: "GitKraken Updater Cache",
        category: "IDE & Editor Caches",
        description: "Downloaded Squirrel/ShipIt update packages for GitKraken",
        icon: "package",
        review_required: false,
    },
    // Containers & Runtimes
    MacDevTarget {
        id: "playwright-browsers",
        rel_path: "Library/Caches/ms-playwright",
        title: "Playwright Browser Binaries",
        category: "Containers & Runtimes",
        description: "Downloaded Chromium/Firefox/WebKit binaries for Playwright",
        icon: "globe",
        review_required: false,
    },
    MacDevTarget {
        id: "cypress-cache",
        rel_path: "Library/Caches/Cypress",
        title: "Cypress Test Runner Cache",
        category: "Containers & Runtimes",
        description: "Cached Cypress binary versions in ~/Library/Caches/Cypress",
        icon: "terminal",
        review_required: false,
    },
    MacDevTarget {
        id: "electron-cache",
        rel_path: "Library/Caches/electron",
        title: "Electron Binary Download Cache",
        category: "Containers & Runtimes",
        description: "Cached Electron framework zips used during local builds",
        icon: "layers",
        review_required: false,
    },
    // Mobile & Android SDK
    MacDevTarget {
        id: "android-system-images",
        rel_path: "Library/Android/sdk/system-images",
        title: "Android Emulator System Images",
        category: "Mobile & SDKs",
        description: "Heavy AVD OS images (review before removing if you use Android Emulator)",
        icon: "smartphone",
        review_required: true,
    },
    MacDevTarget {
        id: "android-ndk",
        rel_path: "Library/Android/sdk/ndk",
        title: "Android NDK Toolchains",
        category: "Mobile & SDKs",
        description: "Native C/C++ Android NDK bundles (review before removing)",
        icon: "smartphone",
        review_required: true,
    },
];

pub fn scan_os_dev_junk(home: &Path) -> Vec<CleanItem> {
    let mut items = Vec::new();

    // 1. Xcode DerivedData (per-project folders)
    let derived_data = home.join("Library/Developer/Xcode/DerivedData");
    if derived_data.exists() {
        if let Ok(entries) = fs::read_dir(&derived_data) {
            let dir_entries: Vec<_> = entries.flatten().collect();
            let dd_items: Vec<CleanItem> = dir_entries
                .into_par_iter()
                .filter_map(|entry| {
                    let path = entry.path();
                    let name = path.file_name()?.to_string_lossy().to_string();
                    if name.starts_with('.') {
                        return None;
                    }
                    let size = get_path_size(&path);
                    if size > 1024 * 1024 {
                        let path_str = path.to_string_lossy().to_string();
                        let safe = is_safe_to_delete(&path_str);
                        Some(CleanItem {
                            id: format!("xcode-dd-{}", name),
                            title: format!("Xcode DerivedData: {}", name),
                            category: "Xcode Junk".to_string(),
                            path: path_str,
                            size_bytes: size,
                            is_safe_to_delete: safe,
                            description:
                                "Intermediary build artifacts, indexes, and logs from Xcode"
                                    .to_string(),
                            icon: Some("hammer".to_string()),
                        })
                    } else {
                        None
                    }
                })
                .collect();
            items.extend(dd_items);
        }
    }

    // 2. JetBrains IDE Caches
    let jetbrains_dir = home.join("Library/Caches/JetBrains");
    if jetbrains_dir.exists() {
        if let Ok(entries) = fs::read_dir(&jetbrains_dir) {
            let dir_entries: Vec<_> = entries.flatten().collect();
            let jb_items: Vec<CleanItem> = dir_entries
                .into_par_iter()
                .filter_map(|entry| {
                    let path = entry.path();
                    let name = path.file_name()?.to_string_lossy().to_string();
                    if name.starts_with('.') {
                        return None;
                    }
                    let size = get_path_size(&path);
                    if size > 1024 * 1024 {
                        let path_str = path.to_string_lossy().to_string();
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

    // 3. Static macOS dev targets
    let static_items: Vec<CleanItem> = MACOS_DEV_TARGETS
        .par_iter()
        .filter_map(|target| {
            let path = home.join(target.rel_path);
            if !path.exists() {
                return None;
            }
            let size = get_path_size(&path);
            if size > 1024 * 1024 {
                let path_str = path.to_string_lossy().to_string();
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
