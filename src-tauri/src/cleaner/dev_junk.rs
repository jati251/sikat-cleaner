use crate::cleaner::disk_util::{expand_path, get_path_size, is_safe_to_delete};
use crate::cleaner::system_junk::{build_summary, empty_summary};
use crate::models::{CleanItem, ScanSummary};
use rayon::prelude::*;
use std::fs;
use std::path::PathBuf;
use walkdir::WalkDir;

struct StaticDevTarget {
    id: &'static str,
    rel_path: &'static str,
    title: &'static str,
    category: &'static str,
    description: &'static str,
    icon: &'static str,
}

const STATIC_DEV_TARGETS: &[StaticDevTarget] = &[
    // Xcode Junk
    StaticDevTarget {
        id: "xcode-device-support",
        rel_path: "Library/Developer/Xcode/iOS DeviceSupport",
        title: "iOS Device Support Symbols",
        category: "Xcode Junk",
        description: "Symbol files for previously connected physical iOS devices",
        icon: "smartphone",
    },
    StaticDevTarget {
        id: "xcode-watchos-support",
        rel_path: "Library/Developer/Xcode/watchOS DeviceSupport",
        title: "watchOS Device Support Symbols",
        category: "Xcode Junk",
        description: "Debug symbol files for connected Apple Watch devices",
        icon: "smartphone",
    },
    StaticDevTarget {
        id: "xcode-tvos-support",
        rel_path: "Library/Developer/Xcode/tvOS DeviceSupport",
        title: "tvOS Device Support Symbols",
        category: "Xcode Junk",
        description: "Debug symbol files for connected Apple TV devices",
        icon: "monitor",
    },
    StaticDevTarget {
        id: "xcode-simulator-cache",
        rel_path: "Library/Developer/CoreSimulator/Caches",
        title: "iOS Simulator Caches",
        category: "Xcode Junk",
        description: "Runtime caches and runtime assets for iOS simulators",
        icon: "monitor",
    },
    StaticDevTarget {
        id: "xcode-archives",
        rel_path: "Library/Developer/Xcode/Archives",
        title: "Xcode Build Archives",
        category: "Xcode Junk",
        description: "Historical .xcarchive app release builds created by Xcode",
        icon: "archive",
    },
    StaticDevTarget {
        id: "xcode-swiftui-previews",
        rel_path: "Library/Developer/Xcode/UserData/Previews/Simulator Devices",
        title: "SwiftUI Preview Simulators",
        category: "Xcode Junk",
        description: "Temporary simulator sandboxes used by Xcode SwiftUI Previews",
        icon: "monitor",
    },
    // Package Managers
    StaticDevTarget {
        id: "cocoapods-cache",
        rel_path: "Library/Caches/CocoaPods",
        title: "CocoaPods Cache",
        category: "Package Managers",
        description: "Cached downloaded podspecs and git repository clones",
        icon: "package",
    },
    StaticDevTarget {
        id: "gradle-cache",
        rel_path: ".gradle/caches",
        title: "Gradle Dependency Cache",
        category: "Package Managers",
        description: "Downloaded jars, aars, and build scripts in ~/.gradle",
        icon: "code-2",
    },
    StaticDevTarget {
        id: "maven-repo",
        rel_path: ".m2/repository",
        title: "Maven Local Repository",
        category: "Package Managers",
        description: "Cached Java/Kotlin Maven artifacts in ~/.m2/repository",
        icon: "code-2",
    },
    StaticDevTarget {
        id: "android-build-cache",
        rel_path: ".android/build-cache",
        title: "Android Build Cache",
        category: "Package Managers",
        description: "Android Studio / SDK build cache in ~/.android",
        icon: "smartphone",
    },
    StaticDevTarget {
        id: "homebrew-cache",
        rel_path: "Library/Caches/Homebrew",
        title: "Homebrew Download Cache",
        category: "Package Managers",
        description: "Cached bottle downloads and git repositories in Homebrew",
        icon: "beer",
    },
    StaticDevTarget {
        id: "cargo-registry-cache",
        rel_path: ".cargo/registry/cache",
        title: "Rust Cargo Crates Cache",
        category: "Package Managers",
        description: "Cached downloaded .crate archives in ~/.cargo/registry",
        icon: "box",
    },
    StaticDevTarget {
        id: "cargo-git-cache",
        rel_path: ".cargo/git",
        title: "Rust Cargo Git Checkouts",
        category: "Package Managers",
        description: "Cached git dependency repositories in ~/.cargo/git",
        icon: "box",
    },
    StaticDevTarget {
        id: "npm-cacache",
        rel_path: ".npm/_cacache",
        title: "NPM Global Cache",
        category: "Package Managers",
        description: "Locally cached npm packages and shasums in ~/.npm",
        icon: "layers",
    },
    StaticDevTarget {
        id: "pnpm-cache",
        rel_path: "Library/Caches/pnpm",
        title: "PNPM Global Cache",
        category: "Package Managers",
        description: "Cached downloaded package tarballs for pnpm",
        icon: "layers",
    },
    StaticDevTarget {
        id: "pnpm-store",
        rel_path: "Library/pnpm/store",
        title: "PNPM Content-Addressable Store",
        category: "Package Managers",
        description: "Shared hard-linked pnpm package store in ~/Library/pnpm/store",
        icon: "layers",
    },
    StaticDevTarget {
        id: "yarn-cache",
        rel_path: ".yarn/cache",
        title: "Yarn Global Cache",
        category: "Package Managers",
        description: "Cached packages in ~/.yarn/cache",
        icon: "layers",
    },
    StaticDevTarget {
        id: "yarn-library-cache",
        rel_path: "Library/Caches/Yarn",
        title: "Yarn macOS Cache",
        category: "Package Managers",
        description: "Cached Yarn tarballs in ~/Library/Caches/Yarn",
        icon: "layers",
    },
    StaticDevTarget {
        id: "bun-cache",
        rel_path: ".bun/install/cache",
        title: "Bun Package Cache",
        category: "Package Managers",
        description: "Cached packages in ~/.bun/install/cache",
        icon: "layers",
    },
    StaticDevTarget {
        id: "pip-cache",
        rel_path: "Library/Caches/pip",
        title: "Python Pip Cache",
        category: "Package Managers",
        description: "Cached wheels and tarballs in ~/Library/Caches/pip",
        icon: "terminal",
    },
    StaticDevTarget {
        id: "uv-cache",
        rel_path: ".cache/uv",
        title: "Python UV Package Cache",
        category: "Package Managers",
        description: "Cached wheels and environments in ~/.cache/uv",
        icon: "terminal",
    },
    StaticDevTarget {
        id: "go-build-cache",
        rel_path: "Library/Caches/go-build",
        title: "Go Build Cache",
        category: "Package Managers",
        description: "Compiled Go build artifacts in ~/Library/Caches/go-build",
        icon: "code-2",
    },
    StaticDevTarget {
        id: "go-mod-cache",
        rel_path: "go/pkg/mod/cache",
        title: "Go Modules Download Cache",
        category: "Package Managers",
        description: "Downloaded Go module zip archives in ~/go/pkg/mod/cache",
        icon: "code-2",
    },
    StaticDevTarget {
        id: "composer-cache",
        rel_path: ".composer/cache",
        title: "PHP Composer Cache",
        category: "Package Managers",
        description: "Cached Composer package archives in ~/.composer/cache",
        icon: "package",
    },
    StaticDevTarget {
        id: "pub-cache",
        rel_path: ".pub-cache",
        title: "Dart / Flutter Pub Cache",
        category: "Package Managers",
        description: "Downloaded Flutter & Dart pub packages in ~/.pub-cache",
        icon: "package",
    },
    StaticDevTarget {
        id: "nuget-cache",
        rel_path: ".nuget/packages",
        title: ".NET NuGet Packages Cache",
        category: "Package Managers",
        description: "Cached NuGet packages in ~/.nuget/packages",
        icon: "package",
    },
    // IDE & Editor Caches
    StaticDevTarget {
        id: "vscode-cached-data",
        rel_path: "Library/Application Support/Code/CachedData",
        title: "VS Code V8 Cached Data",
        category: "IDE & Editor Caches",
        description: "Compiled JS bytecode caches for previous VS Code builds",
        icon: "code-2",
    },
    StaticDevTarget {
        id: "vscode-cache",
        rel_path: "Library/Application Support/Code/Cache",
        title: "VS Code WebView Cache",
        category: "IDE & Editor Caches",
        description: "Temporary Chromium/Electron cache for VS Code",
        icon: "code-2",
    },
    StaticDevTarget {
        id: "vscode-cached-vsix",
        rel_path: "Library/Application Support/Code/CachedExtensionVSIXs",
        title: "VS Code Extension VSIX Cache",
        category: "IDE & Editor Caches",
        description: "Old downloaded extension installers kept by VS Code",
        icon: "code-2",
    },
    StaticDevTarget {
        id: "cursor-cache",
        rel_path: "Library/Application Support/Cursor/Cache",
        title: "Cursor Editor Cache",
        category: "IDE & Editor Caches",
        description: "Temporary Electron & WebView caches for Cursor",
        icon: "code-2",
    },
    StaticDevTarget {
        id: "cursor-cached-data",
        rel_path: "Library/Application Support/Cursor/CachedData",
        title: "Cursor V8 Cached Data",
        category: "IDE & Editor Caches",
        description: "Compiled JS bytecode caches for previous Cursor versions",
        icon: "code-2",
    },
    // Containers & Runtimes
    StaticDevTarget {
        id: "docker-buildx-activity",
        rel_path: ".docker/buildx/activity",
        title: "Docker Buildx Activity Logs",
        category: "Containers & Runtimes",
        description: "Historical buildx build records (preserves your builder configs)",
        icon: "box",
    },
    StaticDevTarget {
        id: "playwright-browsers",
        rel_path: "Library/Caches/ms-playwright",
        title: "Playwright Browser Binaries",
        category: "Containers & Runtimes",
        description: "Downloaded Chromium/Firefox/WebKit binaries for Playwright",
        icon: "globe",
    },
    StaticDevTarget {
        id: "puppeteer-cache",
        rel_path: ".cache/puppeteer",
        title: "Puppeteer Browser Cache",
        category: "Containers & Runtimes",
        description: "Downloaded Chrome-for-Testing binaries for Puppeteer",
        icon: "globe",
    },
    StaticDevTarget {
        id: "cypress-cache",
        rel_path: "Library/Caches/Cypress",
        title: "Cypress Test Runner Cache",
        category: "Containers & Runtimes",
        description: "Cached Cypress binary versions in ~/Library/Caches/Cypress",
        icon: "terminal",
    },
    StaticDevTarget {
        id: "electron-cache",
        rel_path: "Library/Caches/electron",
        title: "Electron Binary Download Cache",
        category: "Containers & Runtimes",
        description: "Cached Electron framework zips used during local builds",
        icon: "layers",
    },
];

pub fn scan_developer_junk() -> ScanSummary {
    let home = match dirs::home_dir() {
        Some(h) => h,
        None => return empty_summary(),
    };

    let mut items: Vec<CleanItem> = Vec::new();

    // 1. Xcode DerivedData (per-project folders)
    let derived_data = home.join("Library/Developer/Xcode/DerivedData");
    if derived_data.exists() {
        if let Ok(entries) = fs::read_dir(&derived_data) {
            let dir_entries: Vec<_> = entries.flatten().collect();
            let dd_items: Vec<CleanItem> = dir_entries
                .into_par_iter()
                .filter_map(|entry| {
                    let path = entry.path();
                    let name = path
                        .file_name()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .to_string();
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

    // 2. JetBrains IDE Caches (per-IDE folders in ~/Library/Caches/JetBrains)
    let jetbrains_dir = home.join("Library/Caches/JetBrains");
    if jetbrains_dir.exists() {
        if let Ok(entries) = fs::read_dir(&jetbrains_dir) {
            let dir_entries: Vec<_> = entries.flatten().collect();
            let jb_items: Vec<CleanItem> = dir_entries
                .into_par_iter()
                .filter_map(|entry| {
                    let path = entry.path();
                    let name = path
                        .file_name()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .to_string();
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

    // 3. Scan all static developer cache targets in parallel
    let static_items: Vec<CleanItem> = STATIC_DEV_TARGETS
        .par_iter()
        .filter_map(|target| {
            let path = home.join(target.rel_path);
            if !path.exists() {
                return None;
            }
            let size = get_path_size(&path);
            if size > 1024 * 1024 {
                let path_str = path.to_string_lossy().to_string();
                // Xcode Archives (dSYMs) and PNPM Store (can back global pnpm binaries) require manual review
                let is_review_item = target.id == "xcode-archives" || target.id == "pnpm-store";
                let safe = is_safe_to_delete(&path_str) && !is_review_item;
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

    build_summary(items)
}

/// Scan project directories for build/dependency artifact folders
/// (e.g. `node_modules`, Rust `target`, `.next`, `.venv`, `__pycache__`, `dist`).
pub fn scan_project_artifacts(
    root_path: &str,
    artifact_names: &[String],
) -> Result<Vec<CleanItem>, String> {
    let root = expand_path(root_path);
    if !root.exists() {
        return Err(format!("Directory does not exist: {}", root.display()));
    }
    if !root.is_dir() {
        return Err(format!("Path is not a directory: {}", root.display()));
    }
    if let Err(e) = fs::read_dir(&root) {
        return Err(format!("Cannot read directory {}: {}", root.display(), e));
    }

    let targets: Vec<&str> = if artifact_names.is_empty() {
        vec!["node_modules"]
    } else {
        artifact_names.iter().map(|s| s.as_str()).collect()
    };

    let mut found_paths: Vec<(PathBuf, String)> = Vec::new();
    let mut it = WalkDir::new(&root)
        .min_depth(1)
        .max_depth(5)
        .follow_links(false)
        .into_iter();

    while let Some(next) = it.next() {
        let entry = match next {
            Ok(e) => e,
            Err(_) => continue,
        };

        if entry.file_type().is_dir() {
            let name = entry.file_name().to_string_lossy();
            if name == ".git" {
                it.skip_current_dir();
                continue;
            }
            if targets.contains(&name.as_ref()) {
                // For Rust `target`, verify sibling Cargo.toml exists so we don't flag random folders named "target"
                if name == "target" {
                    let is_rust = entry
                        .path()
                        .parent()
                        .map(|p| p.join("Cargo.toml").exists())
                        .unwrap_or(false);
                    if !is_rust {
                        continue;
                    }
                }
                found_paths.push((entry.path().to_path_buf(), name.to_string()));
                it.skip_current_dir();
            } else if matches!(name.as_ref(), "node_modules" | "target" | ".venv") {
                it.skip_current_dir();
            }
        }
    }

    let mut items: Vec<CleanItem> = found_paths
        .into_par_iter()
        .filter_map(|(p, artifact_type)| {
            let size = get_path_size(&p);
            if size > 1024 * 1024 {
                let parent_name = p
                    .parent()
                    .and_then(|pp| pp.file_name())
                    .map(|f| f.to_string_lossy().to_string())
                    .unwrap_or_else(|| "project".to_string());
                let path_str = p.to_string_lossy().to_string();
                let desc = match artifact_type.as_str() {
                    "node_modules" => {
                        format!("Re-installable via npm/pnpm/yarn install ({})", parent_name)
                    }
                    "target" => format!(
                        "Rust Cargo build output, rebuildable with cargo build ({})",
                        parent_name
                    ),
                    ".next" => format!(
                        "Next.js build cache, rebuildable with next dev/build ({})",
                        parent_name
                    ),
                    ".venv" => format!(
                        "Python virtual environment in {} (re-creatable)",
                        parent_name
                    ),
                    _ => format!(
                        "Generated {} build artifact in {}",
                        artifact_type, parent_name
                    ),
                };
                Some(CleanItem {
                    id: format!("artifact-{}", path_str),
                    title: format!("{} in {}", artifact_type, parent_name),
                    category: "Project Dependencies".to_string(),
                    path: path_str,
                    size_bytes: size,
                    is_safe_to_delete: true,
                    description: desc,
                    icon: Some("folder-git".to_string()),
                })
            } else {
                None
            }
        })
        .collect();

    items.sort_by_key(|b| std::cmp::Reverse(b.size_bytes));
    Ok(items)
}

/// Backwards-compatible wrapper for scanning `node_modules` only
pub fn scan_project_node_modules(root_path: &str) -> Vec<CleanItem> {
    scan_project_artifacts(root_path, &["node_modules".to_string()]).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn test_scan_project_node_modules_finds_nested_node_modules() {
        let tmp = std::env::temp_dir().join(format!("sikat_test_nm_{}", std::process::id()));
        let proj_nm = tmp.join("my-app/node_modules/some-pkg");
        let nested_nm = tmp.join("my-app/node_modules/some-pkg/node_modules");
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&nested_nm).unwrap();

        let mut f = fs::File::create(proj_nm.join("big.bin")).unwrap();
        f.write_all(&vec![0u8; 1024 * 1024 + 16]).unwrap();

        let results = scan_project_node_modules(&tmp.to_string_lossy());
        assert_eq!(results.len(), 1);
        assert!(results[0].path.ends_with("my-app/node_modules"));

        let _ = fs::remove_dir_all(&tmp);
    }
}
