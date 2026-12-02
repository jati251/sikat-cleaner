use std::fs;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use walkdir::WalkDir;

/// Calculate the total size in bytes of a file or directory recursively.
/// Skips symlinks to prevent loops and double counting.
pub fn get_path_size<P: AsRef<Path>>(path: P) -> u64 {
    let p = path.as_ref();
    let meta = match fs::symlink_metadata(p) {
        Ok(m) => m,
        Err(_) => return 0,
    };

    if meta.file_type().is_symlink() {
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
        .filter_map(|e| e.ok())
        .take(50_000)
    {
        if entry.file_type().is_file() {
            total += entry.metadata().map(|m| m.len()).unwrap_or(0);
        }
    }
    total
}

/// Normalize a path by stripping redundant trailing slashes while keeping "/" intact.
fn normalize_path(path: &Path) -> PathBuf {
    let mut normalized = PathBuf::new();
    for comp in path.components() {
        normalized.push(comp.as_os_str());
    }
    normalized
}

/// Verify that a path is safe to delete and not a critical root/system directory.
pub fn is_safe_to_delete(path_str: &str) -> bool {
    let trimmed = path_str.trim();
    if trimmed.is_empty() {
        return false;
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

    // Disallow critical roots and system prefixes (including anything inside them)
    let forbidden_prefixes = [
        "/System",
        "/bin",
        "/sbin",
        "/usr",
        "/dev",
        "/etc",
        "/private/etc",
        "/private/var/db",
    ];

    for prefix in forbidden_prefixes {
        let prefix_path = Path::new(prefix);
        if p == prefix_path || p.starts_with(prefix_path) {
            return false;
        }
    }

    // Disallow exact top-level system directories
    let forbidden_exact = [
        "/",
        "/Library",
        "/Applications",
        "/Users",
        "/Volumes",
        "/private",
        "/var",
        "/cores",
    ];

    for exact in forbidden_exact {
        if p == Path::new(exact) {
            return false;
        }
    }

    if let Some(home) = dirs::home_dir() {
        let home_norm = normalize_path(&home);
        if p == home_norm {
            return false;
        }
        // Disallow direct top-level subfolders of home (e.g. ~/Library itself, ~/Desktop itself)
        let protected_home_dirs = [
            "Desktop",
            "Documents",
            "Downloads",
            "Library",
            "Movies",
            "Music",
            "Pictures",
            "Public",
            "Applications",
        ];
        for dir_name in protected_home_dirs {
            if p == home_norm.join(dir_name) {
                return false;
            }
        }
    }

    true
}

/// Expands leading `~` or `~/` to user's home directory.
pub fn expand_path<P: AsRef<Path>>(path: P) -> PathBuf {
    let p = path.as_ref();
    let path_str = p.to_string_lossy();
    let trimmed = path_str.trim();

    if trimmed == "~" {
        return dirs::home_dir().unwrap_or_else(|| PathBuf::from("/"));
    }

    if let Some(rest) = trimmed.strip_prefix("~/") {
        if let Some(home) = dirs::home_dir() {
            return home.join(rest);
        }
    }

    PathBuf::from(trimmed)
}

/// Categorize a file extension into a normalized UI file type.
pub fn categorize_extension(ext: &str) -> String {
    match ext.to_lowercase().as_str() {
        "mp4" | "mov" | "mkv" | "avi" | "webm" | "m4v" => "video".to_string(),
        "dmg" | "iso" | "img" | "sparseimage" => "disk_image".to_string(),
        "zip" | "tar" | "gz" | "7z" | "rar" | "pkg" | "xz" | "bz2" => "archive".to_string(),
        "mp3" | "wav" | "flac" | "m4a" | "aac" | "ogg" => "audio".to_string(),
        "pdf" | "psd" | "ai" | "sketch" | "fig" | "doc" | "docx" | "pages" | "xls" | "xlsx"
        | "ppt" | "pptx" => "document".to_string(),
        "ts" | "tsx" | "js" | "jsx" | "rs" | "go" | "py" | "c" | "cpp" | "json" | "toml"
        | "yaml" | "yml" | "html" | "css" | "sqlite" | "db" | "dump" | "sql" => {
            "code".to_string()
        }
        _ => "other".to_string(),
    }
}

/// Extract a `<string>` value for a given `<key>` from an XML plist string.
pub fn extract_plist_string_from_xml(content: &str, key: &str) -> Option<String> {
    let key_tag = format!("<key>{}</key>", key);
    let pos = content.find(&key_tag)?;
    let remainder = &content[pos + key_tag.len()..];
    let str_start = remainder.find("<string>")?;
    let val_start = str_start + "<string>".len();
    let str_end = remainder[val_start..].find("</string>")?;
    Some(remainder[val_start..val_start + str_end].trim().to_string())
}

/// Read an XML or binary macOS plist file as XML text.
pub fn read_plist_as_xml(path: &Path) -> Option<String> {
    if let Ok(content) = fs::read_to_string(path) {
        if content.contains("<plist") {
            return Some(content);
        }
    }

    // Fallback for binary plists using macOS built-in plutil
    let output = Command::new("/usr/bin/plutil")
        .args(["-convert", "xml1", "-o", "-"])
        .arg(path)
        .output()
        .ok()?;

    if output.status.success() {
        String::from_utf8(output.stdout).ok()
    } else {
        None
    }
}

/// Delete path by moving to Trash or direct removal.
/// Never silently falls back to permanent deletion when `use_trash` is true.
pub fn delete_path(path_str: &str, use_trash: bool) -> Result<(), String> {
    if !is_safe_to_delete(path_str) {
        return Err(format!(
            "Safety guard: Refusing to delete protected path: {}",
            path_str
        ));
    }

    let path = normalize_path(Path::new(path_str));
    if !path.exists() && !path.is_symlink() {
        return Ok(());
    }

    // Special case 1: ~/.Trash - never move ~/.Trash to trash or delete .Trash folder itself
    // macOS manages this directory; instead, delete all items INSIDE .Trash
    if let Some(home) = dirs::home_dir() {
        let home_norm = normalize_path(&home);
        if path == home_norm.join(".Trash") {
            return empty_dir_contents(&path);
        }

        // Special case 2: ~/Library/Logs - empty contents so running apps keep their log folder
        if path == home_norm.join("Library/Logs") {
            return empty_dir_contents(&path);
        }
    }

    if use_trash {
        trash::delete(&path).map_err(|e| format!("Failed to move to Trash: {}", e))
    } else {
        direct_delete(&path)
    }
}

/// Empty all entries inside a directory without deleting the directory itself.
/// Reports an error if the directory cannot be read or if any entries fail to delete.
pub fn empty_dir_contents(dir: &Path) -> Result<(), String> {
    let entries = fs::read_dir(dir).map_err(|e| format!("Cannot read directory: {}", e))?;
    let mut errors: Vec<String> = Vec::new();

    for entry in entries.flatten() {
        let p = entry.path();
        let res = if p.is_symlink() {
            fs::remove_file(&p)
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

/// Safely single-quote an argument for POSIX shells, escaping embedded single quotes.
pub fn shell_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "'\\''"))
}

/// Execute a shell command with macOS administrator privileges via osascript,
/// returning clean, user-friendly errors on cancellation or SIP/TCC blocks.
pub fn run_admin_shell(cmd: &str) -> Result<String, String> {
    let escaped = cmd.replace('\\', "\\\\").replace('"', "\\\"");
    let script = format!(
        "do shell script \"{}\" with administrator privileges",
        escaped
    );
    let out = Command::new("/usr/bin/osascript")
        .args(["-e", &script])
        .output()
        .map_err(|e| format!("Failed to request administrator privileges: {}", e))?;

    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        if stderr.contains("User canceled") || stderr.contains("-128") {
            Err("Administrator authorization was canceled.".to_string())
        } else if stderr.contains("Operation not permitted") {
            Err("Protected by macOS SIP/TCC — manage via System Settings or grant Full Disk Access.".to_string())
        } else if stderr.is_empty() {
            Err("Administrator authorization failed.".to_string())
        } else {
            Err("Elevated operation was blocked by macOS permissions.".to_string())
        }
    }
}

fn is_admin_cleanable_system_cache(path: &Path) -> bool {
    let allowed_roots = [
        Path::new("/Library/Caches"),
        Path::new("/Library/Logs/DiagnosticReports"),
    ];
    allowed_roots
        .iter()
        .any(|root| path == *root || path.starts_with(root))
}

fn delete_with_admin_privileges(path: &Path) -> Result<(), String> {
    let path_str = path.to_string_lossy();
    let cmd = format!("/bin/rm -rf {}", shell_quote(&path_str));
    run_admin_shell(&cmd).map(|_| ())
}

fn direct_delete(path: &Path) -> Result<(), String> {
    let res = if path.is_symlink() {
        fs::remove_file(path)
    } else if path.is_dir() {
        fs::remove_dir_all(path)
    } else {
        fs::remove_file(path)
    };

    match res {
        Ok(()) => Ok(()),
        Err(e)
            if (e.kind() == std::io::ErrorKind::PermissionDenied || e.raw_os_error() == Some(1))
                && is_admin_cleanable_system_cache(path) =>
        {
            delete_with_admin_privileges(path)
        }
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_safe_to_delete_blocks_system_and_traversal() {
        assert!(!is_safe_to_delete(""));
        assert!(!is_safe_to_delete("relative/path"));
        assert!(!is_safe_to_delete("/"));
        assert!(!is_safe_to_delete("/Users/"));
        assert!(!is_safe_to_delete("/System/Library/CoreServices"));
        assert!(!is_safe_to_delete("/usr/local/bin"));
        assert!(!is_safe_to_delete("/Users/test/../../etc/passwd"));
        assert!(!is_safe_to_delete("/Applications"));

        if let Some(home) = dirs::home_dir() {
            assert!(!is_safe_to_delete(&home.to_string_lossy()));
            assert!(!is_safe_to_delete(&home.join("Desktop").to_string_lossy()));
            assert!(!is_safe_to_delete(&format!("{}/", home.join("Library").to_string_lossy())));
            assert!(is_safe_to_delete(
                &home.join("Library/Caches/com.example.app").to_string_lossy()
            ));
        }
    }

    #[test]
    fn test_expand_path() {
        if let Some(home) = dirs::home_dir() {
            assert_eq!(expand_path("~"), home);
            assert_eq!(expand_path("~/Downloads"), home.join("Downloads"));
        }
        assert_eq!(expand_path("/tmp/test"), PathBuf::from("/tmp/test"));
    }

    #[test]
    fn test_categorize_extension() {
        assert_eq!(categorize_extension("MP4"), "video");
        assert_eq!(categorize_extension("dmg"), "disk_image");
        assert_eq!(categorize_extension("zip"), "archive");
        assert_eq!(categorize_extension("rs"), "code");
        assert_eq!(categorize_extension("unknownext"), "other");
    }

    #[test]
    fn test_shell_quote_escapes_special_chars() {
        assert_eq!(shell_quote("/tmp/simple"), "'/tmp/simple'");
        assert_eq!(
            shell_quote("/tmp/it's a $(test)"),
            "'/tmp/it'\\''s a $(test)'"
        );
    }
}
