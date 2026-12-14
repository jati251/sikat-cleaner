use crate::core::fs_utils::{
    get_path_size, is_safe_to_delete, is_symlink_or_reparse, validate_scannable_dir,
};
use crate::core::process::silent_command;
use crate::core::scan_summary::{build_summary, empty_summary};
use crate::models::{CleanItem, RuntimeVersionItem, ScanSummary};
use crate::platform;
use rayon::prelude::*;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

struct UniversalDevTarget {
    id: &'static str,
    rel_path: &'static str,
    title: &'static str,
    category: &'static str,
    description: &'static str,
    icon: &'static str,
    review_required: bool,
}

/// Cross-platform developer caches living directly under the user's home directory on both macOS and Windows.
const UNIVERSAL_DEV_TARGETS: &[UniversalDevTarget] = &[
    UniversalDevTarget {
        id: "gradle-cache",
        rel_path: ".gradle/caches",
        title: "Gradle Dependency Cache",
        category: "Package Managers",
        description: "Downloaded jars, aars, and build scripts in ~/.gradle",
        icon: "code-2",
        review_required: false,
    },
    UniversalDevTarget {
        id: "maven-repo",
        rel_path: ".m2/repository",
        title: "Maven Local Repository",
        category: "Package Managers",
        description: "Cached Java/Kotlin Maven artifacts in ~/.m2/repository",
        icon: "code-2",
        review_required: false,
    },
    UniversalDevTarget {
        id: "android-build-cache",
        rel_path: ".android/build-cache",
        title: "Android Build Cache",
        category: "Package Managers",
        description: "Android Studio / SDK build cache in ~/.android",
        icon: "smartphone",
        review_required: false,
    },
    UniversalDevTarget {
        id: "cargo-registry-cache",
        rel_path: ".cargo/registry/cache",
        title: "Rust Cargo Crates Cache",
        category: "Package Managers",
        description: "Cached downloaded .crate archives in ~/.cargo/registry",
        icon: "box",
        review_required: false,
    },
    UniversalDevTarget {
        id: "cargo-git-cache",
        rel_path: ".cargo/git",
        title: "Rust Cargo Git Checkouts",
        category: "Package Managers",
        description: "Cached git dependency repositories in ~/.cargo/git",
        icon: "box",
        review_required: false,
    },
    UniversalDevTarget {
        id: "npm-cacache",
        rel_path: ".npm/_cacache",
        title: "NPM Global Cache",
        category: "Package Managers",
        description: "Locally cached npm packages and shasums in ~/.npm",
        icon: "layers",
        review_required: false,
    },
    UniversalDevTarget {
        id: "yarn-cache",
        rel_path: ".yarn/cache",
        title: "Yarn Global Cache",
        category: "Package Managers",
        description: "Cached packages in ~/.yarn/cache",
        icon: "layers",
        review_required: false,
    },
    UniversalDevTarget {
        id: "bun-cache",
        rel_path: ".bun/install/cache",
        title: "Bun Package Cache",
        category: "Package Managers",
        description: "Cached packages in ~/.bun/install/cache",
        icon: "layers",
        review_required: false,
    },
    UniversalDevTarget {
        id: "uv-cache",
        rel_path: ".cache/uv",
        title: "Python UV Package Cache",
        category: "Package Managers",
        description: "Cached wheels and environments in ~/.cache/uv",
        icon: "terminal",
        review_required: false,
    },
    UniversalDevTarget {
        id: "go-mod-cache",
        rel_path: "go/pkg/mod/cache",
        title: "Go Modules Download Cache",
        category: "Package Managers",
        description: "Downloaded Go module zip archives in ~/go/pkg/mod/cache",
        icon: "code-2",
        review_required: false,
    },
    UniversalDevTarget {
        id: "composer-cache",
        rel_path: ".composer/cache",
        title: "PHP Composer Cache",
        category: "Package Managers",
        description: "Cached Composer package archives in ~/.composer/cache",
        icon: "package",
        review_required: false,
    },
    UniversalDevTarget {
        id: "pub-cache",
        rel_path: ".pub-cache",
        title: "Dart / Flutter Pub Cache",
        category: "Package Managers",
        description: "Downloaded Flutter & Dart pub packages in ~/.pub-cache",
        icon: "package",
        review_required: false,
    },
    UniversalDevTarget {
        id: "nuget-cache",
        rel_path: ".nuget/packages",
        title: ".NET NuGet Packages Cache",
        category: "Package Managers",
        description: "Cached NuGet packages in ~/.nuget/packages",
        icon: "package",
        review_required: false,
    },
    UniversalDevTarget {
        id: "docker-buildx-activity",
        rel_path: ".docker/buildx/activity",
        title: "Docker Buildx Activity Logs",
        category: "Containers & Runtimes",
        description: "Historical buildx build records (preserves your builder configs)",
        icon: "box",
        review_required: false,
    },
    UniversalDevTarget {
        id: "puppeteer-cache",
        rel_path: ".cache/puppeteer",
        title: "Puppeteer Browser Cache",
        category: "Containers & Runtimes",
        description: "Downloaded Chrome-for-Testing binaries for Puppeteer",
        icon: "globe",
        review_required: false,
    },
    UniversalDevTarget {
        id: "codex-runtimes-cache",
        rel_path: ".cache/codex-runtimes",
        title: "Codex Runtimes Cache",
        category: "AI & Tooling Caches",
        description: "Downloaded runtime binaries cached by Codex CLI",
        icon: "terminal",
        review_required: false,
    },
    UniversalDevTarget {
        id: "chrome-devtools-mcp-cache",
        rel_path: ".cache/chrome-devtools-mcp",
        title: "Chrome DevTools MCP Cache",
        category: "AI & Tooling Caches",
        description: "Cached browser/MCP binaries for Chrome DevTools MCP server",
        icon: "globe",
        review_required: false,
    },
    UniversalDevTarget {
        id: "codeium-cache",
        rel_path: ".codeium",
        title: "Codeium AI Local Data",
        category: "AI & Tooling Caches",
        description: "Local language server binaries and caches for Codeium",
        icon: "code-2",
        review_required: true,
    },
    UniversalDevTarget {
        id: "sonarlint-cache",
        rel_path: ".sonarlint",
        title: "SonarLint Analyzer Cache",
        category: "AI & Tooling Caches",
        description: "Cached static analysis plugins and work directories for SonarLint",
        icon: "code-2",
        review_required: false,
    },
    UniversalDevTarget {
        id: "sonar-cache",
        rel_path: ".sonar",
        title: "Sonar Scanner Cache",
        category: "AI & Tooling Caches",
        description: "Downloaded SonarQube scanner libraries in ~/.sonar",
        icon: "code-2",
        review_required: false,
    },
    UniversalDevTarget {
        id: "continue-ai-cache",
        rel_path: ".continue",
        title: "Continue AI Extension Cache",
        category: "AI & Tooling Caches",
        description: "Indexes and cached state for Continue AI coding assistant",
        icon: "code-2",
        review_required: true,
    },
    UniversalDevTarget {
        id: "tabnine-cache",
        rel_path: ".tabnine",
        title: "Tabnine Local AI Cache",
        category: "AI & Tooling Caches",
        description: "Cached local autocomplete binaries and model weights for Tabnine",
        icon: "code-2",
        review_required: true,
    },
    UniversalDevTarget {
        id: "expo-cache",
        rel_path: ".expo",
        title: "Expo CLI & Metro Cache",
        category: "Mobile & SDKs",
        description: "Cached Expo native tools, simulator binaries, and bundler data",
        icon: "smartphone",
        review_required: false,
    },
];

pub fn scan_developer_junk() -> ScanSummary {
    let Some(home) = dirs::home_dir() else {
        return empty_summary();
    };

    let (os_items, universal_items) = rayon::join(
        || platform::dev_junk::scan_os_dev_junk(&home),
        || {
            UNIVERSAL_DEV_TARGETS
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
                .collect::<Vec<CleanItem>>()
        },
    );

    let mut items = Vec::with_capacity(os_items.len() + universal_items.len());
    let mut seen = HashSet::new();
    for item in os_items.into_iter().chain(universal_items) {
        if seen.insert(item.path.clone()) {
            items.push(item);
        }
    }

    build_summary(items)
}

fn detect_active_node_version() -> Option<String> {
    let out = silent_command("node").arg("-v").output().ok()?;
    if out.status.success() {
        let ver = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if !ver.is_empty() {
            return Some(ver);
        }
    }
    None
}

/// Scan installed versions across NVM / nvm-windows, fnm, Volta, Rustup, and SDKMAN
/// while locking currently active/default versions.
pub fn scan_runtime_versions() -> Vec<RuntimeVersionItem> {
    let Some(home) = dirs::home_dir() else {
        return Vec::new();
    };

    let mut versions: Vec<RuntimeVersionItem> = Vec::new();
    let active_node_cli = detect_active_node_version();

    // 1. POSIX NVM (~/.nvm/versions/node/*)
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
        if let Some(ref ver) = active_node_cli {
            active_nvm.insert(ver.clone());
        }
        versions.extend(scan_node_version_dir(&nvm_nodes, "nvm", &active_nvm));
    }

    // 2. nvm-windows (%NVM_HOME% or %APPDATA%\nvm)
    #[cfg(target_os = "windows")]
    {
        let nvm_win = std::env::var_os("NVM_HOME")
            .map(PathBuf::from)
            .or_else(|| dirs::config_dir().map(|d| d.join("nvm")));
        if let Some(nvm_dir) = nvm_win.filter(|p| p.is_dir()) {
            let mut active = HashSet::new();
            if let Some(ref ver) = active_node_cli {
                active.insert(ver.clone());
                active.insert(ver.trim_start_matches('v').to_string());
            }
            if let Ok(entries) = fs::read_dir(&nvm_dir) {
                let ver_dirs: Vec<PathBuf> = entries
                    .flatten()
                    .map(|e| e.path())
                    .filter(|p| {
                        p.is_dir()
                            && p.file_name()
                                .and_then(|n| n.to_str())
                                .map(|n| n.starts_with('v') && n.chars().nth(1).map(|c| c.is_ascii_digit()).unwrap_or(false))
                                .unwrap_or(false)
                    })
                    .collect();
                let items: Vec<RuntimeVersionItem> = ver_dirs
                    .into_par_iter()
                    .filter_map(|p| {
                        let name = p.file_name()?.to_string_lossy().to_string();
                        let size = get_path_size(&p);
                        if size < 1024 * 1024 {
                            return None;
                        }
                        let is_active = active.iter().any(|a| name == *a || format!("v{}", a) == name);
                        Some(RuntimeVersionItem {
                            id: format!("runtime-nvm-win-{}", name),
                            manager: "nvm".to_string(),
                            name: format!("Node.js {}", name),
                            path: p.to_string_lossy().to_string(),
                            size_bytes: size,
                            is_active,
                        })
                    })
                    .collect();
                versions.extend(items);
            }
        }
    }

    // 3. fnm node-versions (macOS ~/.local/share/fnm or ~/Library/Application Support/fnm; Windows %APPDATA%\fnm)
    let fnm_candidates: Vec<PathBuf> = [
        dirs::data_dir().map(|d| d.join("fnm/node-versions")),
        dirs::config_dir().map(|d| d.join("fnm/node-versions")),
        Some(home.join(".fnm/node-versions")),
    ]
    .into_iter()
    .flatten()
    .collect();

    let mut seen_fnm = HashSet::new();
    for fnm_dir in fnm_candidates {
        if fnm_dir.is_dir() {
            let canonical = fs::canonicalize(&fnm_dir).unwrap_or_else(|_| fnm_dir.clone());
            if seen_fnm.insert(canonical) {
                let mut active = HashSet::new();
                if let Some(ref ver) = active_node_cli {
                    active.insert(ver.clone());
                }
                // Inspect fnm aliases/default symlink (works even when macOS GUI lacks node in PATH)
                if let Some(fnm_root) = fnm_dir.parent() {
                    let default_alias = fnm_root.join("aliases").join("default");
                    if let Ok(target) = fs::canonicalize(&default_alias) {
                        for comp in target.components() {
                            let s = comp.as_os_str().to_string_lossy();
                            if s.starts_with('v')
                                && s.chars().nth(1).map(|c| c.is_ascii_digit()).unwrap_or(false)
                            {
                                active.insert(s.to_string());
                            }
                        }
                    }
                }
                versions.extend(scan_node_version_dir(&fnm_dir, "fnm", &active));
            }
        }
    }

    // 4. Rustup toolchains (~/.rustup/toolchains/*)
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
                        .map(|d| d == name || name.starts_with(&format!("{}-", d)))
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

    // 5. SDKMAN candidates (~/.sdkman/candidates/<tool>/<version>)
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
                                .map(|m| is_symlink_or_reparse(&m))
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

fn scan_node_version_dir(
    dir: &Path,
    manager: &str,
    active_set: &HashSet<String>,
) -> Vec<RuntimeVersionItem> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let dir_entries: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect();

    dir_entries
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
            let is_active = active_set.iter().any(|a| {
                name == *a
                    || (a.len() >= 2 && name.starts_with(&format!("{}.", a)))
                    || name.starts_with(&format!("v{}.", a))
            });
            Some(RuntimeVersionItem {
                id: format!("runtime-{}-{}", manager, name),
                manager: manager.to_string(),
                name: format!("Node.js {}", name),
                path: p.to_string_lossy().to_string(),
                size_bytes: size,
                is_active,
            })
        })
        .collect()
}

/// Detect common developer workspace root folders across home and OS-typical drive roots.
pub fn detect_dev_workspaces() -> Vec<String> {
    let candidate_names = [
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

    let mut search_bases: Vec<PathBuf> = Vec::new();
    if let Some(home) = dirs::home_dir() {
        search_bases.push(home);
    }

    // On Windows, developers frequently keep workspaces directly on C:\CODE, D:\Projects, etc.
    #[cfg(target_os = "windows")]
    {
        for drive in ["C:\\", "D:\\", "E:\\"] {
            let dp = PathBuf::from(drive);
            if dp.is_dir() {
                search_bases.push(dp);
            }
        }
    }

    let mut found = Vec::new();
    let mut seen_canonical: HashSet<PathBuf> = HashSet::new();

    for base in search_bases {
        for name in candidate_names {
            let p = base.join(name);
            if p.is_dir() {
                let canonical = fs::canonicalize(&p).unwrap_or_else(|_| p.clone());
                if seen_canonical.insert(canonical) {
                    found.push(p.to_string_lossy().to_string());
                }
            }
        }
    }

    found
}

fn verify_artifact_safety(artifact_name: &str, artifact_path: &Path) -> bool {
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

/// Scan project directories for build/dependency artifact folders.
pub fn scan_project_artifacts(
    root_path: &str,
    artifact_names: &[String],
) -> Result<Vec<CleanItem>, String> {
    let root = validate_scannable_dir(root_path)?;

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
            if entry
                .metadata()
                .map(|m| is_symlink_or_reparse(&m))
                .unwrap_or(false)
            {
                it.skip_current_dir();
                continue;
            }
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
                    ".gradle" => format!("Gradle local build cache in {}", parent_name),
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

pub fn scan_project_node_modules(root_path: &str) -> Vec<CleanItem> {
    scan_project_artifacts(root_path, &["node_modules".to_string()]).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_scan_project_node_modules_finds_nested_node_modules() {
        let tmp = std::env::temp_dir().join(format!("sikat_test_nm_{}", std::process::id()));
        let proj_nm = tmp.join("my-app").join("node_modules").join("some-pkg");
        let nested_nm = proj_nm.join("node_modules");
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&nested_nm).unwrap();

        // Use fs::write so the file handle is flushed and closed immediately;
        // on Windows NTFS, directory enumeration (FindFirstFile/FindNextFile)
        // can report 0 bytes while a write handle is still open.
        fs::write(proj_nm.join("big.bin"), vec![0u8; 1024 * 1024 + 16]).unwrap();

        let results = scan_project_node_modules(&tmp.to_string_lossy());
        assert_eq!(results.len(), 1);
        assert!(results[0].path.ends_with("node_modules"));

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
