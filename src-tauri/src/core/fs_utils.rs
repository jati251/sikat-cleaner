use crate::platform;
use rayon::prelude::*;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::OnceLock;
use walkdir::WalkDir;

#[cfg(target_os = "windows")]
use std::os::windows::fs::MetadataExt as WinMetadataExt;

/// Returns true if metadata represents a symlink or (on Windows) an NTFS reparse point/junction.
pub fn is_symlink_or_reparse(meta: &fs::Metadata) -> bool {
    if meta.file_type().is_symlink() {
        return true;
    }
    #[cfg(target_os = "windows")]
    {
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;
        if (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return true;
        }
    }
    false
}

/// Check if a path is a symlink or NTFS junction without following it.
pub fn is_path_symlink_or_reparse(path: &Path) -> bool {
    fs::symlink_metadata(path)
        .map(|m| is_symlink_or_reparse(&m))
        .unwrap_or(false)
}

/// Calculate the total size in bytes of a file or directory recursively.
/// Skips symlinks and NTFS reparse points to prevent loops and double counting.
pub fn get_path_size<P: AsRef<Path>>(path: P) -> u64 {
    let p = path.as_ref();
    let meta = match fs::symlink_metadata(p) {
        Ok(m) => m,
        Err(_) => return 0,
    };

    if is_symlink_or_reparse(&meta) {
        return 0;
    }

    if meta.is_file() {
        return meta.len();
    }

    let mut total: u64 = 0;
    for entry in WalkDir::new(p)
        .min_depth(1)
        .max_depth(10)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| {
            #[cfg(target_os = "windows")]
            {
                e.metadata()
                    .map(|m| !is_symlink_or_reparse(&m))
                    .unwrap_or(false)
            }
            #[cfg(not(target_os = "windows"))]
            {
                !e.file_type().is_symlink()
            }
        })
        .filter_map(|e| e.ok())
        .take(50_000)
    {
        if entry.file_type().is_file() {
            total = total.saturating_add(entry.metadata().map(|m| m.len()).unwrap_or(0));
        }
    }
    total
}

/// Fast recursive directory sizing for large directories (Storage Overview & System Data X-Ray).
/// Uses `/usr/bin/du -sk` on Unix and a parallel Rayon walker skipping NTFS junctions on Windows.
pub fn fast_dir_bytes(path: &Path) -> u64 {
    if !path.exists() {
        return 0;
    }

    #[cfg(unix)]
    {
        if let Ok(o) = crate::core::process::silent_command("/usr/bin/du")
            .arg("-sk")
            .arg(path)
            .output()
        {
            let text = String::from_utf8_lossy(&o.stdout);
            if let Some(kb) = text
                .split_whitespace()
                .next()
                .and_then(|s| s.parse::<u64>().ok())
            {
                return kb.saturating_mul(1024);
            }
        }
    }

    parallel_dir_bytes(path, 0)
}

fn parallel_dir_bytes(path: &Path, depth: usize) -> u64 {
    if depth >= 32 {
        return 0;
    }
    let Ok(entries) = fs::read_dir(path) else {
        return 0;
    };

    let mut local_bytes: u64 = 0;
    let mut subdirs: Vec<PathBuf> = Vec::new();

    for entry in entries.flatten() {
        let p = entry.path();
        let Ok(meta) = fs::symlink_metadata(&p) else {
            continue;
        };
        if is_symlink_or_reparse(&meta) {
            continue;
        }
        if meta.is_dir() {
            subdirs.push(p);
        } else if meta.is_file() {
            local_bytes = local_bytes.saturating_add(meta.len());
        }
    }

    if subdirs.is_empty() {
        local_bytes
    } else if subdirs.len() == 1 {
        local_bytes.saturating_add(parallel_dir_bytes(&subdirs[0], depth + 1))
    } else {
        let sub_total: u64 = subdirs
            .into_par_iter()
            .map(|sub| parallel_dir_bytes(&sub, depth + 1))
            .sum();
        local_bytes.saturating_add(sub_total)
    }
}

/// Normalize a path by rebuilding components cleanly (strips redundant trailing slashes).
pub fn normalize_path(path: &Path) -> PathBuf {
    let mut normalized = PathBuf::new();
    for comp in path.components() {
        normalized.push(comp.as_os_str());
    }
    normalized
}

/// Validate that a folder/file name is a single safe path segment without traversal characters.
pub fn is_safe_single_segment(name: &str) -> bool {
    let trimmed = name.trim();
    !trimmed.is_empty()
        && !trimmed.contains('/')
        && !trimmed.contains('\\')
        && !trimmed.contains('\0')
        && trimmed != "."
        && trimmed != ".."
        && !trimmed.contains("..")
}

struct ProtectedHomePaths {
    home: PathBuf,
    subdirs: Vec<PathBuf>,
}

fn protected_home_paths() -> Option<&'static ProtectedHomePaths> {
    static CACHE: OnceLock<Option<ProtectedHomePaths>> = OnceLock::new();
    CACHE
        .get_or_init(|| {
            let home = dirs::home_dir()?;
            let home_norm = normalize_path(&home);
            const PROTECTED_NAMES: &[&str] = &[
                "Desktop",
                "Documents",
                "Downloads",
                "Library",
                "AppData",
                "Movies",
                "Videos",
                "Music",
                "Pictures",
                "Public",
                "Applications",
                "Contacts",
                "Favorites",
                "Links",
                "OneDrive",
                "Saved Games",
                "Searches",
            ];
            let subdirs = PROTECTED_NAMES
                .iter()
                .map(|d| home_norm.join(d))
                .collect();
            Some(ProtectedHomePaths {
                home: home_norm,
                subdirs,
            })
        })
        .as_ref()
}

fn is_normalized_path_safe(p: &Path) -> bool {
    if let Some(protected) = protected_home_paths() {
        if paths_equal(p, &protected.home) {
            return false;
        }
        if protected.subdirs.iter().any(|dir| paths_equal(p, dir)) {
            return false;
        }
    }

    platform::safety::is_os_safe_to_delete(p)
}

/// Resolve the nearest existing ancestor via `canonicalize` and re-attach remaining segments
/// so symlinked parent directories cannot bypass path safety guards.
fn canonicalize_parent_for_safety(p: &Path) -> Option<PathBuf> {
    // Check parent (not the leaf itself, because deleting a symlink itself is safe if its parent is safe).
    let parent = p.parent()?;
    let leaf = p.file_name()?;
    let mut ancestor = parent;
    let mut tail: Vec<&std::ffi::OsStr> = vec![leaf];
    while !ancestor.exists() {
        let name = ancestor.file_name()?;
        tail.push(name);
        ancestor = ancestor.parent()?;
    }
    let mut resolved = fs::canonicalize(ancestor).ok()?;
    for seg in tail.into_iter().rev() {
        resolved.push(seg);
    }
    Some(normalize_path(&resolved))
}

/// Verify that a path is safe to delete and not a critical root/system/user directory.
pub fn is_safe_to_delete(path_str: &str) -> bool {
    let trimmed = path_str.trim();
    if trimmed.is_empty()
        || trimmed.contains('\n')
        || trimmed.contains('\r')
        || trimmed.contains('\0')
    {
        return false;
    }

    // Allow platform-specific virtual clean targets (e.g. Windows Recycle Bin sentinel)
    if platform::safety::is_virtual_clean_target(trimmed) {
        return true;
    }

    let raw_path = Path::new(trimmed);
    if !raw_path.is_absolute() {
        return false;
    }

    // Reject path traversal components (e.g. /Users/foo/../../System)
    if raw_path
        .components()
        .any(|c| matches!(c, Component::ParentDir))
    {
        return false;
    }

    let p = normalize_path(raw_path);
    if !is_normalized_path_safe(&p) {
        return false;
    }

    // Also verify canonicalized parent path so a symlinked ancestor cannot redirect deletion
    // into a protected system or user directory.
    if let Some(canon) = canonicalize_parent_for_safety(&p) {
        if !paths_equal(&canon, &p) && !is_normalized_path_safe(&canon) {
            return false;
        }
    }

    true
}

/// Compare two paths using OS-appropriate case sensitivity (case-insensitive on Windows).
pub fn paths_equal(a: &Path, b: &Path) -> bool {
    #[cfg(target_os = "windows")]
    {
        a.to_string_lossy()
            .eq_ignore_ascii_case(&b.to_string_lossy())
    }
    #[cfg(not(target_os = "windows"))]
    {
        a == b
    }
}

/// Expands leading `~`, `~/`, or `~\` to the user's home directory.
pub fn expand_path<P: AsRef<Path>>(path: P) -> PathBuf {
    let p = path.as_ref();
    let path_str = p.to_string_lossy();
    let trimmed = path_str.trim();

    if trimmed == "~" {
        return dirs::home_dir()
            .unwrap_or_else(|| PathBuf::from(platform::capabilities::default_root_path()));
    }

    if let Some(rest) = trimmed
        .strip_prefix("~/")
        .or_else(|| trimmed.strip_prefix("~\\"))
    {
        if let Some(home) = dirs::home_dir() {
            return home.join(rest);
        }
    }

    PathBuf::from(trimmed)
}

/// Categorize a file extension into a normalized UI file type.
pub fn categorize_extension(ext: &str) -> String {
    match ext.to_lowercase().as_str() {
        "mp4" | "mov" | "mkv" | "avi" | "webm" | "m4v" | "wmv" => "video".to_string(),
        "dmg" | "iso" | "img" | "sparseimage" | "vhd" | "vhdx" => "disk_image".to_string(),
        "zip" | "tar" | "gz" | "tgz" | "7z" | "rar" | "pkg" | "mpkg" | "xip" | "msi" | "msix"
        | "msixbundle" | "cab" | "xz" | "bz2" => "archive".to_string(),
        "mp3" | "wav" | "flac" | "m4a" | "aac" | "ogg" | "wma" => "audio".to_string(),
        "pdf" | "psd" | "ai" | "sketch" | "fig" | "doc" | "docx" | "pages" | "xls" | "xlsx"
        | "ppt" | "pptx" => "document".to_string(),
        "ts" | "tsx" | "js" | "jsx" | "rs" | "go" | "py" | "c" | "cpp" | "cs" | "java"
        | "json" | "toml" | "yaml" | "yml" | "html" | "css" | "sqlite" | "db" | "dump" | "sql"
        | "ps1" | "sh" => "code".to_string(),
        _ => "other".to_string(),
    }
}

/// Delete path by moving to Trash/Recycle Bin or direct removal.
/// Never silently falls back to permanent deletion when `use_trash` is true.
pub fn delete_path(path_str: &str, use_trash: bool) -> Result<(), String> {
    if let Some(res) = platform::safety::try_handle_special_delete(path_str) {
        return res;
    }

    if !is_safe_to_delete(path_str) {
        return Err(format!(
            "Safety guard: Refusing to delete protected path: {}",
            path_str
        ));
    }

    let path = normalize_path(Path::new(path_str));
    if !path.exists() && !is_path_symlink_or_reparse(&path) {
        return Ok(());
    }

    // Some system/runtime folders (e.g., ~/.Trash, ~/Library/Logs, %TEMP%, C:\Windows\Temp)
    // must be emptied in-place so the OS/apps keep the parent directory intact.
    if platform::safety::should_empty_in_place(&path) {
        return empty_dir_contents(&path);
    }

    if use_trash {
        trash::delete(&path).map_err(|e| format!("Failed to move to Trash: {}", e))
    } else {
        direct_delete(&path)
    }
}

/// Empty all entries inside a directory without deleting the directory itself.
pub fn empty_dir_contents(dir: &Path) -> Result<(), String> {
    let entries = fs::read_dir(dir).map_err(|e| format!("Cannot read directory: {}", e))?;
    let mut errors: Vec<String> = Vec::new();

    for entry in entries.flatten() {
        let p = entry.path();
        let res = if is_path_symlink_or_reparse(&p) {
            fs::remove_file(&p).or_else(|_| fs::remove_dir(&p))
        } else if p.is_dir() {
            fs::remove_dir_all(&p)
        } else {
            fs::remove_file(&p)
        };

        if let Err(e) = res {
            errors.push(format!("{}: {}", p.display(), e));
        }
    }

    if errors.is_empty() {
        Ok(())
    } else {
        Err(format!(
            "Failed to delete {} item(s): {}",
            errors.len(),
            errors.into_iter().take(3).collect::<Vec<_>>().join("; ")
        ))
    }
}

fn direct_delete(path: &Path) -> Result<(), String> {
    let res = if is_path_symlink_or_reparse(path) {
        fs::remove_file(path).or_else(|_| fs::remove_dir(path))
    } else if path.is_dir() {
        fs::remove_dir_all(path)
    } else {
        fs::remove_file(path)
    };

    match res {
        Ok(()) => Ok(()),
        Err(e)
            if (e.kind() == std::io::ErrorKind::PermissionDenied
                || e.raw_os_error() == Some(1)
                || e.raw_os_error() == Some(5))
                && platform::safety::is_admin_cleanable_system_cache(path) =>
        {
            platform::safety::delete_with_admin_privileges(path)
        }
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_categorize_extension() {
        assert_eq!(categorize_extension("MP4"), "video");
        assert_eq!(categorize_extension("dmg"), "disk_image");
        assert_eq!(categorize_extension("zip"), "archive");
        assert_eq!(categorize_extension("msi"), "archive");
        assert_eq!(categorize_extension("rs"), "code");
        assert_eq!(categorize_extension("unknownext"), "other");
    }

    #[test]
    fn test_expand_path() {
        if let Some(home) = dirs::home_dir() {
            assert_eq!(expand_path("~"), home);
            assert_eq!(expand_path("~/Downloads"), home.join("Downloads"));
        }
    }

    #[test]
    fn test_is_safe_to_delete_blocks_empty_relative_and_home() {
        assert!(!is_safe_to_delete(""));
        assert!(!is_safe_to_delete("relative/path"));
        if let Some(home) = dirs::home_dir() {
            assert!(!is_safe_to_delete(&home.to_string_lossy()));
            assert!(!is_safe_to_delete(&home.join("Desktop").to_string_lossy()));
            assert!(!is_safe_to_delete(
                &home.join("Documents").to_string_lossy()
            ));
        }
    }
}
