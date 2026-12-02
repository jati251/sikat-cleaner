use crate::models::{PlatformCapabilities, PlatformInfo};
use std::path::{Path, PathBuf};

pub fn default_root_path() -> String {
    "/".to_string()
}

pub fn default_root_label() -> String {
    "Macintosh HD".to_string()
}

pub fn permission_denied_message() -> String {
    "macOS requires Full Disk Access permission to view and analyze this folder.".to_string()
}

pub fn user_media_and_doc_dirs(home: &Path) -> Vec<PathBuf> {
    vec![
        home.join("Downloads"),
        home.join("Documents"),
        home.join("Movies"),
        home.join("Desktop"),
        home.join("Pictures"),
        home.join("Music"),
    ]
}

pub fn is_excluded_home_scan_dir(name: &str) -> bool {
    matches!(name, "Library" | "Applications" | "Public")
}

pub fn installer_and_archive_extensions() -> &'static [&'static str] {
    &[
        "dmg", "pkg", "mpkg", "iso", "xip", "img", "zip", "tar", "gz", "tgz", "7z", "rar", "xz",
        "bz2",
    ]
}

pub fn storage_overview_extra_roots() -> Vec<(String, PathBuf, bool)> {
    let mut roots = Vec::new();
    let apps_dir = PathBuf::from("/Applications");
    if apps_dir.exists() {
        roots.push(("Applications".to_string(), apps_dir, true));
    }
    roots
}

pub fn get_platform_info() -> PlatformInfo {
    let home_dir = dirs::home_dir()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|| "/".to_string());

    PlatformInfo {
        os: "macos".to_string(),
        arch: std::env::consts::ARCH.to_string(),
        os_label: "macOS".to_string(),
        device_noun: "Mac".to_string(),
        file_manager_name: "Finder".to_string(),
        trash_name: "Trash".to_string(),
        settings_app_name: "System Settings".to_string(),
        shell_name: "Zsh".to_string(),
        shell_profile_label: "~/.zshrc".to_string(),
        root_path: default_root_path(),
        root_label: default_root_label(),
        apps_dir_path: "/Applications".to_string(),
        media_dir_label: "Movies".to_string(),
        media_dir_path: "~/Movies".to_string(),
        path_separator: "/".to_string(),
        home_dir,
        installer_extensions: vec![
            "dmg".to_string(),
            "pkg".to_string(),
            "mpkg".to_string(),
            "iso".to_string(),
            "xip".to_string(),
            "img".to_string(),
        ],
        installer_label: ".dmg/.pkg".to_string(),
        workspace_placeholder: "~/CODE or ~/Projects".to_string(),
        capabilities: PlatformCapabilities {
            full_disk_access: true,
            rosetta_audit: std::env::consts::ARCH == "aarch64",
            window_overlay_titlebar: true,
            uses_si_bytes: true,
            brew_services: true,
            windows_services: false,
            apfs_snapshots: true,
            shell_profiler: true,
        },
    }
}
