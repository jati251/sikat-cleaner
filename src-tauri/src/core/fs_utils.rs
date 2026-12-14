use crate::platform;
use rayon::prelude::*;
use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};
use std::sync::OnceLock;

#[cfg(target_os = "windows")]
use std::os::windows::fs::MetadataExt as WinMetadataExt;

/// Cross-platform permission error check (avoids treating Unix EIO=5 as Windows ERROR_ACCESS_DENIED=5).
pub fn is_permission_error(e: &io::Error) -> bool {
    if e.kind() == io::ErrorKind::PermissionDenied {
        return true;
    }
    #[cfg(unix)]
    if matches!(e.raw_os_error(), Some(1) | Some(13)) {
        return true;
    }
    #[cfg(windows)]
    if e.raw_os_error() == Some(5) {
        return true;
    }
    false
}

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

/// Calculate the total size in bytes of a file or directory recursively using parallel Rayon traversal.
/// Skips symlinks, NTFS reparse points, and cloud-backed mounts to prevent loops, hangs, and double counting.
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

    parallel_dir_bytes(p, 0, 16)
}

/// Fast recursive directory sizing for large directories (Storage Overview & System Data X-Ray).
/// Uses an in-process parallel Rayon walker that skips symlinks, NTFS junctions, and CloudStorage mounts.
pub fn fast_dir_bytes(path: &Path) -> u64 {
    let meta = match fs::symlink_metadata(path) {
        Ok(m) => m,
        Err(_) => return 0,
    };
    if is_symlink_or_reparse(&meta) {
        return 0;
    }
    if meta.is_file() {
        return meta.len();
    }
    parallel_dir_bytes(path, 0, 32)
}

fn should_skip_sizing_dir(name: &std::ffi::OsStr) -> bool {
    let Some(s) = name.to_str() else {
        return false;
    };
    #[cfg(target_os = "macos")]
    {
        matches!(s, "CloudStorage" | "Mobile Documents" | "Volumes" | "dev")
    }
    #[cfg(target_os = "windows")]
    {
        s.eq_ignore_ascii_case("System Volume Information")
            || s.eq_ignore_ascii_case("$Recycle.Bin")
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        matches!(s, "proc" | "sys" | "dev")
    }
}

fn parallel_dir_bytes(path: &Path, depth: usize, max_depth: usize) -> u64 {
    if depth >= max_depth {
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
            if !should_skip_sizing_dir(&entry.file_name()) {
                subdirs.push(p);
            }
        } else if meta.is_file() {
            local_bytes = local_bytes.saturating_add(meta.len());
        }
    }

    if subdirs.is_empty() {
        local_bytes
    } else if subdirs.len() == 1 {
        local_bytes.saturating_add(parallel_dir_bytes(&subdirs[0], depth + 1, max_depth))
    } else {
        let sub_total: u64 = subdirs
            .into_par_iter()
            .map(|sub| parallel_dir_bytes(&sub, depth + 1, max_depth))
            .sum();
        local_bytes.saturating_add(sub_total)
    }
}

/// Validate a user-supplied target directory before scanning.
pub fn validate_scannable_dir(raw: &str) -> Result<PathBuf, String> {
    let expanded = expand_path(raw);
    if !expanded.exists() {
        return Err(format!("Directory does not exist: {}", expanded.display()));
    }
    if !expanded.is_dir() {
        return Err(format!("Path is not a directory: {}", expanded.display()));
    }
    if let Err(e) = fs::read_dir(&expanded) {
        return Err(format!("Cannot read directory {}: {}", expanded.display(), e));
    }
    Ok(expanded)
}

/// Normalize a path by stripping Windows verbatim `\\?\` prefixes and rebuilding components cleanly.
pub fn normalize_path(path: &Path) -> PathBuf {
    #[cfg(target_os = "windows")]
    let cleaned_owned: PathBuf = {
        let raw = path.to_string_lossy();
        if let Some(rest) = raw.strip_prefix(r"\\?\UNC\") {
            PathBuf::from(format!(r"\\{}", rest))
        } else if let Some(rest) = raw.strip_prefix(r"\\?\") {
            PathBuf::from(rest)
        } else {
            path.to_path_buf()
        }
    };
    #[cfg(target_os = "windows")]
    let target: &Path = &cleaned_owned;
    #[cfg(not(target_os = "windows"))]
    let target: &Path = path;

    let mut normalized = PathBuf::new();
    for comp in target.components() {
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
    // into a protected system or user directory. Fail closed if an existing ancestor cannot be canonicalized.
    match canonicalize_parent_for_safety(&p) {
        Some(canon) => {
            if !paths_equal(&canon, &p) && !is_normalized_path_safe(&canon) {
                return false;
            }
        }
        None => {
            // If parent exists on disk yet canonicalize failed (e.g. unreadable/broken symlink chain), fail closed.
            if p.parent().map(|par| par.exists()).unwrap_or(false) {
                return false;
            }
        }
    }

    true
}

/// Compare two paths using OS-appropriate case sensitivity (case-insensitive on Windows and macOS APFS).
pub fn paths_equal(a: &Path, b: &Path) -> bool {
    #[cfg(any(target_os = "windows", target_os = "macos"))]
    {
        a.to_string_lossy()
            .eq_ignore_ascii_case(&b.to_string_lossy())
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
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
    let trimmed = path_str.trim();

    if let Some(res) = platform::safety::try_handle_special_delete(trimmed) {
        return res;
    }

    if !is_safe_to_delete(trimmed) {
        return Err(format!(
            "Safety guard: Refusing to delete protected path: {}",
            trimmed
        ));
    }

    let path = normalize_path(Path::new(trimmed));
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
/// Falls back to elevated admin deletion if permission is denied on an allowlisted system cache.
pub fn empty_dir_contents(dir: &Path) -> Result<(), String> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e)
            if is_permission_error(&e)
                && platform::safety::is_admin_cleanable_system_cache(dir) =>
        {
            return platform::safety::delete_with_admin_privileges(dir);
        }
        Err(e) => return Err(format!("Cannot read directory: {}", e)),
    };

    let mut errors: Vec<String> = Vec::new();
    let mut had_permission_error = false;

    for entry in entries.flatten() {
        let p = entry.path();
        let res = match fs::symlink_metadata(&p) {
            Ok(meta) if is_symlink_or_reparse(&meta) => {
                fs::remove_file(&p).or_else(|_| fs::remove_dir(&p))
            }
            Ok(meta) if meta.is_dir() => fs::remove_dir_all(&p),
            Ok(_) => fs::remove_file(&p),
            Err(e) => Err(e),
        };

        if let Err(e) = res {
            if is_permission_error(&e) {
                had_permission_error = true;
            }
            errors.push(format!("{}: {}", p.display(), e));
        }
    }

    if errors.is_empty() {
        Ok(())
    } else if had_permission_error && platform::safety::is_admin_cleanable_system_cache(dir) {
        platform::safety::delete_with_admin_privileges(dir)
    } else {
        Err(format!(
            "Failed to delete {} item(s): {}",
            errors.len(),
            errors.into_iter().take(3).collect::<Vec<_>>().join("; ")
        ))
    }
}

fn direct_delete(path: &Path) -> Result<(), String> {
    let res = match fs::symlink_metadata(path) {
        Ok(meta) if is_symlink_or_reparse(&meta) => {
            fs::remove_file(path).or_else(|_| fs::remove_dir(path))
        }
        Ok(meta) if meta.is_dir() => fs::remove_dir_all(path),
        Ok(_) => fs::remove_file(path),
        Err(e) => Err(e),
    };

    match res {
        Ok(()) => Ok(()),
        Err(e)
            if is_permission_error(&e)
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
            // Verify case-insensitive protection on macOS/Windows
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            {
                assert!(!is_safe_to_delete(&home.join("desktop").to_string_lossy()));
                assert!(!is_safe_to_delete(
                    &format!("  {}  ", home.join("Desktop").to_string_lossy())
                ));
            }
        }
        #[cfg(target_os = "macos")]
        {
            assert!(!is_safe_to_delete("/system"));
            assert!(!is_safe_to_delete("/library"));
            assert!(!is_safe_to_delete("/applications"));
            assert!(!is_safe_to_delete("/Library/Extensions/foo.kext"));
        }
    }

    #[test]
    fn test_is_permission_error_platform_specific() {
        let perm = io::Error::new(io::ErrorKind::PermissionDenied, "denied");
        assert!(is_permission_error(&perm));
        #[cfg(unix)]
        {
            // EIO = 5 on Unix must NOT be misclassified as PermissionDenied
            let eio = io::Error::from_raw_os_error(5);
            assert!(!is_permission_error(&eio));
        }
    }
}
