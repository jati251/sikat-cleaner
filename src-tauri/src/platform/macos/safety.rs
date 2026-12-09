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

pub fn is_os_safe_to_delete(p: &Path) -> bool {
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

    true
}

pub fn should_empty_in_place(p: &Path) -> bool {
    if p == Path::new("/Library/Logs/DiagnosticReports") {
        return true;
    }
    if let Some(home) = dirs::home_dir() {
        let home_norm = normalize_path(&home);
        if p == home_norm.join(".Trash")
            || p == home_norm.join("Library/Logs")
            || p == home_norm.join("Library/Saved Application State")
            || p == home_norm.join("Library/HTTPStorages")
            || p == home_norm.join("Library/Application Support/com.apple.sharedfilelist")
        {
            return true;
        }
    }
    false
}

pub fn is_admin_cleanable_system_cache(path: &Path) -> bool {
    let allowed_roots = [
        Path::new("/Library/Caches"),
        Path::new("/Library/Logs/DiagnosticReports"),
    ];
    let lexical_ok = allowed_roots
        .iter()
        .any(|root| path == *root || path.starts_with(root));
    if !lexical_ok {
        return false;
    }
    if let Some(parent) = path.parent() {
        if let Ok(canon_parent) = std::fs::canonicalize(parent) {
            if let Some(leaf) = path.file_name() {
                let canon = normalize_path(&canon_parent.join(leaf));
                return allowed_roots
                    .iter()
                    .any(|root| canon == *root || canon.starts_with(root));
            }
        }
    }
    true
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
            Err("Elevated operation was blocked by macOS permissions.".to_string())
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
