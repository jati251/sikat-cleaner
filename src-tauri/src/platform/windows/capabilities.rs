use crate::models::{PlatformCapabilities, PlatformInfo};
use std::path::{Path, PathBuf};

pub fn system_drive_letter() -> String {
    std::env::var("SystemDrive")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "C:".to_string())
}

pub fn default_root_path() -> String {
    format!("{}\\", system_drive_letter())
}

pub fn default_root_label() -> String {
    format!("Local Disk ({})", system_drive_letter())
}

pub fn permission_denied_message() -> String {
    "Windows denied access to this protected system folder. Try running Sikat Cleaner as Administrator or inspect a user folder.".to_string()
}

pub fn user_media_and_doc_dirs(home: &Path) -> Vec<PathBuf> {
    vec![
        home.join("Downloads"),
        home.join("Documents"),
        home.join("Videos"),
        home.join("Desktop"),
        home.join("Pictures"),
        home.join("Music"),
    ]
}

pub fn is_excluded_home_scan_dir(name: &str) -> bool {
    let lower = name.to_lowercase();
    matches!(
        lower.as_str(),
        "appdata"
            | "application data"
            | "local settings"
            | "nethood"
            | "printhood"
            | "recent"
            | "sendto"
            | "start menu"
            | "templates"
            | "cookies"
            | "my documents"
            | "contacts"
            | "searches"
            | "intelgraphicsprofiles"
    )
}

pub fn installer_and_archive_extensions() -> &'static [&'static str] {
    &[
        "exe",
        "msi",
        "msix",
        "msixbundle",
        "iso",
        "img",
        "cab",
        "zip",
        "tar",
        "gz",
        "tgz",
        "7z",
        "rar",
        "xz",
        "bz2",
    ]
}

pub fn storage_overview_extra_roots() -> Vec<(String, PathBuf, bool)> {
    let mut roots = Vec::new();
    let drive = default_root_path();

    let pf = std::env::var_os("ProgramFiles")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(&drive).join("Program Files"));
    if pf.exists() {
        roots.push(("Program Files".to_string(), pf, true));
    }
    let pf86 = std::env::var_os("ProgramFiles(x86)")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(&drive).join("Program Files (x86)"));
    if pf86.exists() && pf86 != roots.first().map(|r| r.1.clone()).unwrap_or_default() {
        roots.push(("Program Files (x86)".to_string(), pf86, true));
    }
    roots
}

pub fn get_platform_info() -> PlatformInfo {
    let home_dir = dirs::home_dir()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(default_root_path);
    let drive = default_root_path();

    PlatformInfo {
        os: "windows".to_string(),
        arch: std::env::consts::ARCH.to_string(),
        os_label: "Windows".to_string(),
        device_noun: "PC".to_string(),
        file_manager_name: "File Explorer".to_string(),
        trash_name: "Recycle Bin".to_string(),
        settings_app_name: "Windows Settings".to_string(),
        shell_name: "PowerShell".to_string(),
        shell_profile_label: "$PROFILE".to_string(),
        root_path: drive.clone(),
        root_label: default_root_label(),
        apps_dir_path: format!("{}Program Files", drive),
        media_dir_label: "Videos".to_string(),
        media_dir_path: "~/Videos".to_string(),
        path_separator: "\\".to_string(),
        home_dir,
        installer_extensions: vec![
            "exe".to_string(),
            "msi".to_string(),
            "msix".to_string(),
            "msixbundle".to_string(),
            "iso".to_string(),
            "cab".to_string(),
        ],
        installer_label: ".exe/.msi".to_string(),
        workspace_placeholder: "C:\\CODE or ~/Projects".to_string(),
        capabilities: PlatformCapabilities {
            full_disk_access: false,
            rosetta_audit: false,
            window_overlay_titlebar: false,
            uses_si_bytes: false,
            brew_services: false,
            windows_services: true,
            apfs_snapshots: false,
            shell_profiler: true,
        },
    }
}
