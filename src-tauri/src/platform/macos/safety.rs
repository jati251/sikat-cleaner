use crate::core::fs_utils::normalize_path;
use crate::core::process::{shell_quote, silent_command};
use std::path::Path;

pub fn is_virtual_clean_target(_path_str: &str) -> bool {
    false
}

pub fn virtual_target_size(_path_str: &str) -> Option<u64> {
    None
}

pub fn try_handle_special_delete(_path_str: &str) -> Option<Result<(), String>> {
    None
}

fn lower_path_str(p: &Path) -> String {
    let s = p.to_string_lossy().to_ascii_lowercase();
    if s.len() > 1 {
        s.trim_end_matches('/').to_string()
    } else {
        s
    }
}

fn matches_prefix_ci(lower: &str, prefix_lower: &str) -> bool {
    lower == prefix_lower
        || lower
            .strip_prefix(prefix_lower)
            .map(|rest| rest.starts_with('/'))
            .unwrap_or(false)
}

pub fn is_os_safe_to_delete(p: &Path) -> bool {
    let lower = lower_path_str(p);

    const FORBIDDEN_PREFIXES: &[&str] = &[
        "/system",
        "/bin",
        "/sbin",
        "/usr",
        "/dev",
        "/etc",
        "/private/etc",
        "/private/var/db",
        "/private/var/vm",
        "/private/var/root",
        "/library/extensions",
        "/library/frameworks",
        "/library/systemextensions",
        "/library/apple",
        "/library/keychains",
    ];

    for prefix in FORBIDDEN_PREFIXES {
        if matches_prefix_ci(&lower, prefix) {
            return false;
        }
    }

    const FORBIDDEN_EXACT: &[&str] = &[
        "/",
        "/library",
        "/applications",
        "/users",
        "/volumes",
        "/private",
        "/var",
        "/cores",
    ];

    if FORBIDDEN_EXACT.iter().any(|exact| lower == *exact) {
        return false;
    }

    if let Some(home) = dirs::home_dir() {
        let home_lower = lower_path_str(&normalize_path(&home));
        let keychains = format!("{}/library/keychains", home_lower);
        let mobilesync = format!("{}/library/application support/mobilesync", home_lower);
        if matches_prefix_ci(&lower, &keychains) || matches_prefix_ci(&lower, &mobilesync) {
            return false;
        }
    }

    true
}

pub fn should_empty_in_place(p: &Path) -> bool {
    let lower = lower_path_str(p);
    if lower == "/library/logs/diagnosticreports" {
        return true;
    }
    if let Some(home) = dirs::home_dir() {
        let home_lower = lower_path_str(&normalize_path(&home));
        const IN_PLACE_SUFFIXES: &[&str] = &[
            "/.trash",
            "/library/logs",
            "/library/saved application state",
            "/library/httpstorages",
            "/library/application support/com.apple.sharedfilelist",
        ];
        if IN_PLACE_SUFFIXES
            .iter()
            .any(|suffix| lower == format!("{}{}", home_lower, suffix))
        {
            return true;
        }
    }
    false
}

pub fn is_admin_cleanable_system_cache(path: &Path) -> bool {
    const ALLOWED_ROOTS: &[&str] = &["/library/caches", "/library/logs/diagnosticreports"];

    let lower = lower_path_str(path);
    let lexical_ok = ALLOWED_ROOTS
        .iter()
        .any(|root| matches_prefix_ci(&lower, root));
    if !lexical_ok {
        return false;
    }

    // Fail closed if parent cannot be canonicalized (prevents symlink escape).
    let Some(parent) = path.parent() else {
        return false;
    };
    let Ok(canon_parent) = std::fs::canonicalize(parent) else {
        return false;
    };
    let Some(leaf) = path.file_name() else {
        return false;
    };
    let canon = normalize_path(&canon_parent.join(leaf));
    let canon_lower = lower_path_str(&canon);
    ALLOWED_ROOTS
        .iter()
        .any(|root| matches_prefix_ci(&canon_lower, root))
}

/// Execute a shell command with macOS administrator privileges via osascript.
pub fn run_admin_command(cmd: &str) -> Result<String, String> {
    if cmd.contains('\n') || cmd.contains('\r') || cmd.contains('\0') {
        return Err("Safety guard: Rejected control characters in elevated command.".to_string());
    }
    let escaped = cmd.replace('\\', "\\\\").replace('"', "\\\"");
    let script = format!(
        "do shell script \"{}\" with administrator privileges",
        escaped
    );
    let out = silent_command("/usr/bin/osascript")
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
            let truncated: String = stderr.chars().take(240).collect();
            Err(format!("Elevated operation failed: {}", truncated))
        }
    }
}

pub fn delete_with_admin_privileges(path: &Path) -> Result<(), String> {
    let path_str = path.to_string_lossy();
    let quoted = shell_quote(&path_str);
    let cmd = if should_empty_in_place(path) {
        format!(
            "/usr/bin/find {} -mindepth 1 -maxdepth 1 -exec /bin/rm -rf {{}} +",
            quoted
        )
    } else {
        format!("/bin/rm -rf {}", quoted)
    };
    run_admin_command(&cmd).map(|_| ())
}
