use crate::cleaner::disk_util::{expand_path, get_path_size, is_safe_to_delete};
use crate::cleaner::system_junk::{build_summary, empty_summary};
use crate::models::{CleanItem, RuntimeVersionItem, ScanSummary};
use rayon::prelude::*;
use std::collections::HashSet;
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
    // Modern AI Tools & MCP Caches
    StaticDevTarget {
        id: "codex-runtimes-cache",
        rel_path: ".cache/codex-runtimes",
        title: "Codex Runtimes Cache",
        category: "AI & Tooling Caches",
        description: "Downloaded runtime binaries cached by Codex CLI",
        icon: "terminal",
    },
    StaticDevTarget {
        id: "chrome-devtools-mcp-cache",
        rel_path: ".cache/chrome-devtools-mcp",
        title: "Chrome DevTools MCP Cache",
        category: "AI & Tooling Caches",
        description: "Cached browser/MCP binaries for Chrome DevTools MCP server",
        icon: "globe",
    },
    StaticDevTarget {
        id: "codeium-cache",
        rel_path: ".codeium",
        title: "Codeium AI Local Data",
        category: "AI & Tooling Caches",
        description: "Local language server binaries and caches for Codeium",
        icon: "code-2",
    },
    StaticDevTarget {
        id: "sonarlint-cache",
        rel_path: ".sonarlint",
        title: "SonarLint Analyzer Cache",
        category: "AI & Tooling Caches",
        description: "Cached static analysis plugins and work directories for SonarLint",
        icon: "code-2",
    },
    StaticDevTarget {
        id: "sonar-cache",
        rel_path: ".sonar",
        title: "Sonar Scanner Cache",
        category: "AI & Tooling Caches",
        description: "Downloaded SonarQube scanner libraries in ~/.sonar",
        icon: "code-2",
    },
    StaticDevTarget {
        id: "continue-ai-cache",
        rel_path: ".continue",
        title: "Continue AI Extension Cache",
        category: "AI & Tooling Caches",
        description: "Indexes and cached state for Continue AI coding assistant",
        icon: "code-2",
    },
    StaticDevTarget {
        id: "tabnine-cache",
        rel_path: ".tabnine",
        title: "Tabnine Local AI Cache",
        category: "AI & Tooling Caches",
        description: "Cached local autocomplete binaries and model weights for Tabnine",
        icon: "code-2",
    },
    StaticDevTarget {
        id: "gitkraken-shipit-cache",
        rel_path: "Library/Caches/com.axosoft.gitkraken.ShipIt",
        title: "GitKraken Updater Cache",
        category: "IDE & Editor Caches",
        description: "Downloaded Squirrel/ShipIt update packages for GitKraken",
        icon: "package",
    },
    // Mobile & Android SDK Artifacts
    StaticDevTarget {
        id: "expo-cache",
        rel_path: ".expo",
        title: "Expo CLI & Metro Cache",
        category: "Mobile & SDKs",
        description: "Cached Expo native tools, simulator binaries, and bundler data",
        icon: "smartphone",
    },
    StaticDevTarget {
        id: "android-system-images",
        rel_path: "Library/Android/sdk/system-images",
        title: "Android Emulator System Images",
        category: "Mobile & SDKs",
        description: "Heavy AVD OS images (review before removing if you use Android Emulator)",
        icon: "smartphone",
    },
    StaticDevTarget {
        id: "android-ndk",
        rel_path: "Library/Android/sdk/ndk",
        title: "Android NDK Toolchains",
        category: "Mobile & SDKs",
        description: "Native C/C++ Android NDK bundles (review before removing)",
        icon: "smartphone",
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
                // Review-required items that could impact active mobile builds or global stores
                let is_review_item = matches!(
                    target.id,
                    "xcode-archives"
                        | "pnpm-store"
                        | "android-system-images"
                        | "android-ndk"
                        | "codeium-cache"
                        | "continue-ai-cache"
                        | "tabnine-cache"
                );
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

/// Scan installed versions across NVM, Rustup, and SDKMAN so users can safely prune
/// unused older runtimes while protecting currently active/default versions.
pub fn scan_runtime_versions() -> Vec<RuntimeVersionItem> {
    let Some(home) = dirs::home_dir() else {
        return Vec::new();
    };

    let mut versions: Vec<RuntimeVersionItem> = Vec::new();

    // 1. NVM Node.js versions (~/.nvm/versions/node/*)
    let nvm_nodes = home.join(".nvm/versions/node");
    if nvm_nodes.is_dir() {
        let mut active_nvm: HashSet<String> = HashSet::new();
        if let Ok(def) = fs::read_to_string(home.join(".nvm/alias/default")) {
            let trimmed = def.trim().to_string();
            if !trimmed.is_empty() {
                active_nvm.insert(trimmed.clone());
                if !trimmed.starts_with('v') {
                    active_nvm.insert(format!("v{}", trimmed));
                }
            }
        }
        // Also detect active `node -v` if available
        if let Ok(out) = std::process::Command::new("/usr/bin/env")
            .args(["node", "-v"])
            .output()
        {
            if out.status.success() {
                let ver = String::from_utf8_lossy(&out.stdout).trim().to_string();
                if !ver.is_empty() {
                    active_nvm.insert(ver);
                }
            }
        }

        if let Ok(entries) = fs::read_dir(&nvm_nodes) {
            let dir_entries: Vec<PathBuf> = entries
                .flatten()
                .map(|e| e.path())
                .filter(|p| p.is_dir())
                .collect();

            let nvm_items: Vec<RuntimeVersionItem> = dir_entries
                .into_par_iter()
                .filter_map(|p| {
                    let name = p.file_name()?.to_string_lossy().to_string();
                    if name.starts_with('.') {
                        return None;
                    }
                    let size = get_path_size(&p);
                    if size < 1024 * 1024 {
                        return None;
                    }
                    let is_active = active_nvm.iter().any(|a| {
                        name == *a
                            || (a.len() >= 2 && name.starts_with(&format!("{}.", a)))
                            || name.starts_with(&format!("v{}.", a))
                    });
                    let path_str = p.to_string_lossy().to_string();
                    Some(RuntimeVersionItem {
                        id: format!("runtime-nvm-{}", name),
                        manager: "nvm".to_string(),
                        name: format!("Node.js {}", name),
                        path: path_str,
                        size_bytes: size,
                        is_active,
                    })
                })
                .collect();

            versions.extend(nvm_items);
        }
    }

    // 2. Rustup toolchains (~/.rustup/toolchains/*)
    let rustup_dir = home.join(".rustup/toolchains");
    if rustup_dir.is_dir() {
        let default_toolchain = fs::read_to_string(home.join(".rustup/settings.toml"))
            .ok()
            .and_then(|content| {
                content.lines().find_map(|line| {
                    let trimmed = line.trim();
                    trimmed
                        .strip_prefix("default_toolchain")
                        .and_then(|r| r.split_once('='))
                        .map(|(_, v)| v.trim().trim_matches('"').to_string())
                })
            });

        if let Ok(entries) = fs::read_dir(&rustup_dir) {
            let dir_entries: Vec<PathBuf> = entries
                .flatten()
                .map(|e| e.path())
                .filter(|p| p.is_dir())
                .collect();

            let rust_items: Vec<RuntimeVersionItem> = dir_entries
                .into_par_iter()
                .filter_map(|p| {
                    let name = p.file_name()?.to_string_lossy().to_string();
                    if name.starts_with('.') {
                        return None;
                    }
                    let size = get_path_size(&p);
                    if size < 1024 * 1024 {
                        return None;
                    }
                    let is_active = default_toolchain
                        .as_deref()
                        .map(|d| d == name || name.starts_with(d))
                        .unwrap_or(false);
                    Some(RuntimeVersionItem {
                        id: format!("runtime-rustup-{}", name),
                        manager: "rustup".to_string(),
                        name: format!("Rust {}", name),
                        path: p.to_string_lossy().to_string(),
                        size_bytes: size,
                        is_active,
                    })
                })
                .collect();

            versions.extend(rust_items);
        }
    }

    // 3. SDKMAN candidates (~/.sdkman/candidates/<tool>/<version>)
    let sdkman_dir = home.join(".sdkman/candidates");
    if sdkman_dir.is_dir() {
        if let Ok(tool_entries) = fs::read_dir(&sdkman_dir) {
            for tool_entry in tool_entries.flatten() {
                let tool_path = tool_entry.path();
                if !tool_path.is_dir() {
                    continue;
                }
                let tool_name = tool_entry.file_name().to_string_lossy().to_string();
                let current_target = fs::read_link(tool_path.join("current"))
                    .ok()
                    .and_then(|t| t.file_name().map(|n| n.to_string_lossy().to_string()));

                if let Ok(ver_entries) = fs::read_dir(&tool_path) {
                    let ver_paths: Vec<PathBuf> = ver_entries
                        .flatten()
                        .map(|e| e.path())
                        .filter(|p| {
                            let is_link = fs::symlink_metadata(p)
                                .map(|m| m.file_type().is_symlink())
                                .unwrap_or(false);
                            !is_link && p.is_dir()
                        })
                        .collect();

                    let sdk_items: Vec<RuntimeVersionItem> = ver_paths
                        .into_par_iter()
                        .filter_map(|p| {
                            let ver = p.file_name()?.to_string_lossy().to_string();
                            if ver.starts_with('.') || ver == "current" {
                                return None;
                            }
                            let size = get_path_size(&p);
                            if size < 1024 * 1024 {
                                return None;
                            }
                            let is_active = current_target.as_deref() == Some(ver.as_str());
                            Some(RuntimeVersionItem {
                                id: format!("runtime-sdkman-{}-{}", tool_name, ver),
                                manager: "sdkman".to_string(),
                                name: format!("{} {}", tool_name, ver),
                                path: p.to_string_lossy().to_string(),
                                size_bytes: size,
                                is_active,
                            })
                        })
                        .collect();

                    versions.extend(sdk_items);
                }
            }
        }
    }

    versions.sort_by_key(|b| std::cmp::Reverse(b.size_bytes));
    versions
}

/// Detect common developer workspace root folders in the user's home directory
/// (e.g. `~/CODE`, `~/Projects`, `~/Developer`, `~/Workspace`).
pub fn detect_dev_workspaces() -> Vec<String> {
    let Some(home) = dirs::home_dir() else {
        return Vec::new();
    };

    let candidates = [
        "CODE",
        "Code",
        "code",
        "Projects",
        "projects",
        "Developer",
        "Workspace",
        "Workspaces",
        "dev",
        "Repos",
        "src",
    ];

    let mut found = Vec::new();
    let mut seen_canonical: HashSet<PathBuf> = HashSet::new();

    for name in candidates {
        let p = home.join(name);
        if p.is_dir() {
            let canonical = fs::canonicalize(&p).unwrap_or_else(|_| p.clone());
            if seen_canonical.insert(canonical) {
                found.push(p.to_string_lossy().to_string());
            }
        }
    }

    found
}

fn verify_artifact_safety(artifact_name: &str, artifact_path: &std::path::Path) -> bool {
    let Some(parent) = artifact_path.parent() else {
        return false;
    };

    match artifact_name {
        "target" => parent.join("Cargo.toml").exists() || parent.join("pom.xml").exists(),
        "build" => {
            parent.join("package.json").exists()
                || parent.join("build.gradle").exists()
                || parent.join("build.gradle.kts").exists()
                || parent.join("CMakeLists.txt").exists()
                || parent.join("pubspec.yaml").exists()
                || parent.join("pyproject.toml").exists()
                || parent.join("Makefile").exists()
        }
        "out" => {
            parent.join("package.json").exists()
                || parent.join("next.config.js").exists()
                || parent.join("next.config.mjs").exists()
                || parent.join("next.config.ts").exists()
        }
        "Pods" => parent.join("Podfile").exists(),
        _ => true,
    }
}

/// Scan project directories for build/dependency artifact folders
/// (e.g. `node_modules`, Rust `target`, `.next`, `build`, `dist`, `out`, `.venv`, `.nuxt`, `.turbo`, `Pods`, `.gradle`, `__pycache__`).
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
        vec!["node_modules", "target", ".next", "build", "dist"]
    } else {
        artifact_names.iter().map(|s| s.as_str()).collect()
    };

    let mut found_paths: Vec<(PathBuf, String)> = Vec::new();
    let mut it = WalkDir::new(&root)
        .min_depth(1)
        .max_depth(7)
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
                if !verify_artifact_safety(name.as_ref(), entry.path()) {
                    continue;
                }
                found_paths.push((entry.path().to_path_buf(), name.to_string()));
                it.skip_current_dir();
            } else if matches!(
                name.as_ref(),
                "node_modules" | "target" | ".venv" | "Pods" | ".git"
            ) {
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
                        "Rust/Maven build output, rebuildable anytime ({})",
                        parent_name
                    ),
                    ".next" => format!(
                        "Next.js build cache, rebuildable with next dev/build ({})",
                        parent_name
                    ),
                    "build" | "dist" | "out" => format!(
                        "Compiled {} output in {} (rebuildable from source)",
                        artifact_type, parent_name
                    ),
                    ".venv" => format!(
                        "Python virtual environment in {} (re-creatable)",
                        parent_name
                    ),
                    "Pods" => format!(
                        "CocoaPods dependencies in {} (re-installable via pod install)",
                        parent_name
                    ),
                    ".gradle" => format!(
                        "Gradle local build cache in {}",
                        parent_name
                    ),
                    ".turbo" | ".nuxt" | ".svelte-kit" | "__pycache__" => format!(
                        "Framework/runtime cache {} in {}",
                        artifact_type, parent_name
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

    #[test]
    fn test_verify_artifact_safety_rejects_unmarked_build_and_target() {
        let tmp = std::env::temp_dir().join(format!("sikat_test_safe_{}", std::process::id()));
        let random_build = tmp.join("random-docs/build");
        let random_target = tmp.join("random-docs/target");
        let rust_target = tmp.join("rust-app/target");
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&random_build).unwrap();
        fs::create_dir_all(&random_target).unwrap();
        fs::create_dir_all(&rust_target).unwrap();
        fs::write(tmp.join("rust-app/Cargo.toml"), "[package]\nname=\"demo\"\n").unwrap();

        assert!(!verify_artifact_safety("build", &random_build));
        assert!(!verify_artifact_safety("target", &random_target));
        assert!(verify_artifact_safety("target", &rust_target));

        let _ = fs::remove_dir_all(&tmp);
    }
}
