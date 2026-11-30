use crate::cleaner::disk_util::{
    delete_path, extract_plist_string_from_xml, read_plist_as_xml,
};
use crate::models::StartupItem;
use std::fs;
use std::path::{Path, PathBuf};

fn allowed_startup_dirs() -> Vec<(PathBuf, &'static str)> {
    let mut dirs_list = Vec::new();
    if let Some(home) = dirs::home_dir() {
        dirs_list.push((home.join("Library/LaunchAgents"), "User"));
    }
    dirs_list.push((PathBuf::from("/Library/LaunchAgents"), "System"));
    dirs_list.push((PathBuf::from("/Library/LaunchDaemons"), "System"));
    dirs_list
}

fn is_valid_startup_plist_path(path: &Path) -> bool {
    let parent = match path.parent() {
        Some(p) => p,
        None => return false,
    };
    let in_allowed_dir = allowed_startup_dirs()
        .iter()
        .any(|(dir, _)| dir.as_path() == parent);

    if !in_allowed_dir {
        return false;
    }

    let file_name = path
        .file_name()
        .unwrap_or_default()
        .to_string_lossy();

    file_name.ends_with(".plist")
        || file_name.ends_with(".plist.disabled")
        || file_name.ends_with(".plist.bak")
}

pub fn scan_startup_items() -> Vec<StartupItem> {
    let mut items = Vec::new();

    for (dir, scope) in allowed_startup_dirs() {
        if !dir.exists() {
            continue;
        }

        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                let file_name = path
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_string();

                let is_plist = file_name.ends_with(".plist");
                let is_disabled =
                    file_name.ends_with(".plist.disabled") || file_name.ends_with(".plist.bak");

                if is_plist || is_disabled {
                    let label = read_plist_as_xml(&path)
                        .and_then(|xml| extract_plist_string_from_xml(&xml, "Label"))
                        .unwrap_or_else(|| {
                            file_name
                                .trim_end_matches(".disabled")
                                .trim_end_matches(".bak")
                                .trim_end_matches(".plist")
                                .to_string()
                        });

                    let friendly_name = label
                        .strip_prefix("com.")
                        .or_else(|| label.strip_prefix("org."))
                        .unwrap_or(&label)
                        .replace('.', " ");

                    let path_str = path.to_string_lossy().to_string();
                    items.push(StartupItem {
                        id: format!("startup-{}", path_str),
                        name: capitalize_words(&friendly_name),
                        path: path_str,
                        label,
                        scope: scope.to_string(),
                        is_enabled: !is_disabled,
                    });
                }
            }
        }
    }

    items.sort_by_key(|a| a.name.to_lowercase());
    items
}

fn capitalize_words(s: &str) -> String {
    s.split_whitespace()
        .map(|w| {
            let mut c = w.chars();
            match c.next() {
                None => String::new(),
                Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
            }
        })
        .collect::<Vec<String>>()
        .join(" ")
}

pub fn toggle_startup_item(path_str: &str, enable: bool) -> Result<(), String> {
    let path = PathBuf::from(path_str);
    if !is_valid_startup_plist_path(&path) {
        return Err(format!(
            "Safety guard: Path is not a valid LaunchAgent/LaunchDaemon plist: {}",
            path_str
        ));
    }
    if !path.exists() {
        return Err("Startup plist file not found".to_string());
    }

    if enable {
        if let Some(new_path) = path_str
            .strip_suffix(".disabled")
            .or_else(|| path_str.strip_suffix(".bak"))
        {
            if Path::new(new_path).exists() {
                return Err(format!(
                    "Cannot enable: an active plist already exists at {}",
                    new_path
                ));
            }
            fs::rename(&path, new_path).map_err(|e| e.to_string())?;
        }
    } else if !path_str.ends_with(".disabled") && !path_str.ends_with(".bak") {
        let new_path = format!("{}.disabled", path_str);
        if Path::new(&new_path).exists() {
            return Err(format!(
                "Cannot disable: a disabled backup already exists at {}",
                new_path
            ));
        }
        fs::rename(&path, new_path).map_err(|e| e.to_string())?;
    }

    Ok(())
}

pub fn remove_startup_item(path_str: &str) -> Result<(), String> {
    let path = Path::new(path_str);
    if !is_valid_startup_plist_path(path) {
        return Err(format!(
            "Safety guard: Path is not a valid LaunchAgent/LaunchDaemon plist: {}",
            path_str
        ));
    }
    delete_path(path_str, false)
}
