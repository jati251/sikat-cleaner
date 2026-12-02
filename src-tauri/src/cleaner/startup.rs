use crate::cleaner::disk_util::{
    delete_path, extract_plist_string_from_xml, read_plist_as_xml,
};
use crate::models::{BackgroundExtensionItem, BrewServiceItem, StartupItem};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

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

/// Extract the target executable path from `<key>Program</key>` or the first
/// `<string>` inside `<key>ProgramArguments</key>` in an XML plist.
pub fn extract_program_path_from_xml(xml: &str) -> Option<String> {
    if let Some(prog) = extract_plist_string_from_xml(xml, "Program") {
        if !prog.is_empty() {
            return Some(prog);
        }
    }

    let key_tag = "<key>ProgramArguments</key>";
    let pos = xml.find(key_tag)?;
    let remainder = &xml[pos + key_tag.len()..];
    let arr_start = remainder.find("<array>")?;
    let arr_body = &remainder[arr_start + "<array>".len()..];
    let arr_end = arr_body.find("</array>")?;
    let inside = &arr_body[..arr_end];

    let str_start = inside.find("<string>")?;
    let val_start = str_start + "<string>".len();
    let str_end = inside[val_start..].find("</string>")?;
    let candidate = inside[val_start..val_start + str_end].trim().to_string();
    if candidate.is_empty() {
        None
    } else {
        Some(candidate)
    }
}

/// Parse `launchctl list` output into a map of `label -> (is_running, last_exit_status)`.
pub fn parse_launchctl_list(output: &str) -> HashMap<String, (bool, Option<i32>)> {
    let mut map = HashMap::new();
    for line in output.lines().skip(1) {
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.len() < 3 {
            continue;
        }
        let is_running = cols[0] != "-";
        let exit_status = cols[1].parse::<i32>().ok();
        let label = cols[2..].join(" ");
        map.insert(label, (is_running, exit_status));
    }
    map
}

fn load_launchctl_statuses() -> HashMap<String, (bool, Option<i32>)> {
    match Command::new("/bin/launchctl").arg("list").output() {
        Ok(o) if o.status.success() => {
            let text = String::from_utf8_lossy(&o.stdout);
            parse_launchctl_list(&text)
        }
        _ => HashMap::new(),
    }
}

fn check_program_orphan(plist_path: &Path, program_path: Option<&str>) -> bool {
    // Broken symlink plist is immediately orphaned
    if let Ok(meta) = fs::symlink_metadata(plist_path) {
        if meta.file_type().is_symlink() && !plist_path.exists() {
            return true;
        }
    }

    let Some(prog) = program_path else {
        return false;
    };

    if !prog.starts_with('/') {
        return false;
    }

    // Ignore generic shell/interpreter wrappers unless we can check deeper
    if matches!(
        prog,
        "/bin/sh" | "/bin/bash" | "/bin/zsh" | "/usr/bin/open" | "/usr/bin/env"
    ) {
        return false;
    }

    !Path::new(prog).exists()
}

pub fn scan_startup_items() -> Vec<StartupItem> {
    let mut items = Vec::new();
    let launchctl_map = load_launchctl_statuses();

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
                    let xml_opt = read_plist_as_xml(&path);
                    let label = xml_opt
                        .as_deref()
                        .and_then(|xml| extract_plist_string_from_xml(xml, "Label"))
                        .unwrap_or_else(|| {
                            file_name
                                .trim_end_matches(".disabled")
                                .trim_end_matches(".bak")
                                .trim_end_matches(".plist")
                                .to_string()
                        });

                    let program_path = xml_opt
                        .as_deref()
                        .and_then(extract_program_path_from_xml);
                    let is_orphan = check_program_orphan(&path, program_path.as_deref());

                    let (is_running, last_exit_status) = launchctl_map
                        .get(&label)
                        .copied()
                        .unwrap_or((false, None));

                    let friendly_name = label
                        .strip_prefix("com.")
                        .or_else(|| label.strip_prefix("org."))
                        .or_else(|| label.strip_prefix("us."))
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
                        program_path,
                        is_orphan,
                        is_running,
                        last_exit_status,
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

fn current_uid() -> Option<String> {
    let out = Command::new("/usr/bin/id").arg("-u").output().ok()?;
    if out.status.success() {
        Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        None
    }
}

fn is_user_launch_agent(path: &Path) -> bool {
    dirs::home_dir()
        .map(|home| path.starts_with(home.join("Library/LaunchAgents")))
        .unwrap_or(false)
}

fn bootout_user_agent(plist_path: &Path) {
    if let Some(uid) = current_uid() {
        let domain = format!("gui/{}", uid);
        let _ = Command::new("/bin/launchctl")
            .args(["bootout", &domain])
            .arg(plist_path)
            .output();
    }
}

fn bootstrap_user_agent(plist_path: &Path) {
    if let Some(uid) = current_uid() {
        let domain = format!("gui/{}", uid);
        let _ = Command::new("/bin/launchctl")
            .args(["bootstrap", &domain])
            .arg(plist_path)
            .output();
    }
}

fn run_admin_shell(cmd: &str) -> Result<(), String> {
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
        Ok(())
    } else {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        Err(if stderr.is_empty() {
            "Administrator authorization was canceled or failed.".to_string()
        } else {
            stderr
        })
    }
}

fn shell_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "'\\''"))
}

pub fn toggle_startup_item(path_str: &str, enable: bool) -> Result<(), String> {
    let path = PathBuf::from(path_str);
    if !is_valid_startup_plist_path(&path) {
        return Err(format!(
            "Safety guard: Path is not a valid LaunchAgent/LaunchDaemon plist: {}",
            path_str
        ));
    }
    if !path.exists() && !path.is_symlink() {
        return Err("Startup plist file not found".to_string());
    }

    let is_user = is_user_launch_agent(&path);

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
            if let Err(e) = fs::rename(&path, new_path) {
                if !is_user && e.kind() == std::io::ErrorKind::PermissionDenied {
                    run_admin_shell(&format!(
                        "/bin/mv {} {}",
                        shell_quote(path_str),
                        shell_quote(new_path)
                    ))?;
                } else {
                    return Err(e.to_string());
                }
            }
            if is_user {
                bootstrap_user_agent(Path::new(new_path));
            }
        }
    } else if !path_str.ends_with(".disabled") && !path_str.ends_with(".bak") {
        let new_path = format!("{}.disabled", path_str);
        if Path::new(&new_path).exists() {
            return Err(format!(
                "Cannot disable: a disabled backup already exists at {}",
                new_path
            ));
        }
        if is_user {
            bootout_user_agent(&path);
        }
        if let Err(e) = fs::rename(&path, &new_path) {
            if !is_user && e.kind() == std::io::ErrorKind::PermissionDenied {
                run_admin_shell(&format!(
                    "/bin/launchctl bootout system {} 2>/dev/null || true; /bin/mv {} {}",
                    shell_quote(path_str),
                    shell_quote(path_str),
                    shell_quote(&new_path)
                ))?;
            } else {
                return Err(e.to_string());
            }
        }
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

    let is_user = is_user_launch_agent(path);
    if is_user {
        bootout_user_agent(path);
    }

    match delete_path(path_str, false) {
        Ok(()) => Ok(()),
        Err(e) if !is_user && e.to_lowercase().contains("permission denied") => {
            run_admin_shell(&format!(
                "/bin/launchctl bootout system {} 2>/dev/null || true; /bin/rm -f {}",
                shell_quote(path_str),
                shell_quote(path_str)
            ))
        }
        Err(e) => Err(e),
    }
}

// ---------------------------------------------------------------------------
// Homebrew Background Services
// ---------------------------------------------------------------------------

fn find_brew_binary() -> Option<&'static str> {
    for candidate in ["/opt/homebrew/bin/brew", "/usr/local/bin/brew"] {
        if Path::new(candidate).exists() {
            return Some(candidate);
        }
    }
    None
}

pub fn scan_brew_services() -> Vec<BrewServiceItem> {
    let Some(brew) = find_brew_binary() else {
        return Vec::new();
    };

    let out = match Command::new(brew).args(["services", "list"]).output() {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).to_string(),
        _ => return Vec::new(),
    };

    let mut services = Vec::new();
    for line in out.lines().skip(1) {
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.len() < 2 {
            continue;
        }
        let name = cols[0].to_string();
        let status = cols[1].to_string();
        let user = cols.get(2).map(|s| s.to_string());
        let plist_path = if cols.len() >= 4 {
            Some(cols[3..].join(" "))
        } else {
            None
        };
        let is_running = status == "started" || status == "scheduled";

        services.push(BrewServiceItem {
            name,
            status,
            user,
            plist_path,
            is_running,
        });
    }

    services.sort_by(|a, b| b.is_running.cmp(&a.is_running).then(a.name.cmp(&b.name)));
    services
}

pub fn toggle_brew_service(name: &str, start: bool) -> Result<String, String> {
    // Validate service name strictly (alphanumeric, @, ., _, -)
    if name.is_empty()
        || !name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '@' | '.' | '_' | '-'))
    {
        return Err(format!("Invalid Homebrew service name: {}", name));
    }

    let brew = find_brew_binary().ok_or_else(|| "Homebrew is not installed.".to_string())?;
    let action = if start { "start" } else { "stop" };
    let out = Command::new(brew)
        .args(["services", action, name])
        .output()
        .map_err(|e| format!("Failed to invoke brew services: {}", e))?;

    if out.status.success() {
        Ok(format!(
            "Homebrew service '{}' {} successfully.",
            name,
            if start { "started" } else { "stopped" }
        ))
    } else {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        Err(if stderr.is_empty() {
            format!("Failed to {} Homebrew service '{}'.", action, name)
        } else {
            stderr
        })
    }
}

// ---------------------------------------------------------------------------
// Background Extensions, CoreAudio HAL Drivers & Privileged Helper Tools
// ---------------------------------------------------------------------------

fn installed_app_tokens() -> HashSet<String> {
    let mut tokens = HashSet::new();
    let app_dirs = [
        PathBuf::from("/Applications"),
        dirs::home_dir()
            .map(|h| h.join("Applications"))
            .unwrap_or_default(),
    ];

    for dir in app_dirs {
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if let Some(stem) = p.file_stem().and_then(|s| s.to_str()) {
                    let norm: String = stem
                        .to_lowercase()
                        .chars()
                        .filter(|c| c.is_ascii_alphanumeric())
                        .collect();
                    if norm.len() >= 3 {
                        tokens.insert(norm);
                    }
                }
                if p.extension().and_then(|e| e.to_str()) == Some("app") {
                    if let Some(xml) = read_plist_as_xml(&p.join("Contents/Info.plist")) {
                        if let Some(bid) = extract_plist_string_from_xml(&xml, "CFBundleIdentifier")
                        {
                            for seg in bid.to_lowercase().split('.') {
                                if seg.len() >= 3
                                    && !matches!(
                                        seg,
                                        "com" | "org" | "net" | "app" | "mac" | "macos" | "desktop"
                                    )
                                {
                                    tokens.insert(seg.to_string());
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    tokens
}

fn matches_installed_app(identifier: &str, app_tokens: &HashSet<String>) -> bool {
    let lower = identifier.to_lowercase();
    // Always treat Apple-owned items as non-orphan
    if lower.starts_with("com.apple.") {
        return true;
    }

    let cleaned: String = lower
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { ' ' })
        .collect();

    for word in cleaned.split_whitespace() {
        if word.len() < 4
            || matches!(
                word,
                "com"
                    | "org"
                    | "net"
                    | "mac"
                    | "macos"
                    | "driver"
                    | "plugin"
                    | "audio"
                    | "helper"
                    | "agent"
                    | "daemon"
                    | "updater"
                    | "autoupdate"
                    | "extension"
                    | "wireguard"
                    | "provider"
                    | "vpnprovider"
                    | "streaming"
                    | "microphone"
                    | "speakers"
                    | "licensing"
                    | "licensingv2"
                    | "licensingv3"
            )
        {
            continue;
        }
        if app_tokens
            .iter()
            .any(|t| t.contains(word) || word.contains(t.as_str()))
        {
            return true;
        }
    }

    false
}

pub fn scan_background_extensions() -> Vec<BackgroundExtensionItem> {
    let app_tokens = installed_app_tokens();
    let mut items = Vec::new();

    // 1. CoreAudio HAL Drivers (/Library/Audio/Plug-Ins/HAL)
    let hal_dir = Path::new("/Library/Audio/Plug-Ins/HAL");
    if let Ok(entries) = fs::read_dir(hal_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            let name = p
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            if name.starts_with('.') {
                continue;
            }
            let stem = name.trim_end_matches(".driver");
            let is_orphan = !matches_installed_app(stem, &app_tokens);
            let path_str = p.to_string_lossy().to_string();
            items.push(BackgroundExtensionItem {
                id: format!("hal-{}", path_str),
                kind: "audio_driver".to_string(),
                name: stem.to_string(),
                identifier: name,
                path: Some(path_str),
                status: "Loaded in CoreAudio".to_string(),
                is_orphan,
                can_delete: true,
            });
        }
    }

    // 2. Privileged Helper Tools (/Library/PrivilegedHelperTools)
    let helpers_dir = Path::new("/Library/PrivilegedHelperTools");
    if let Ok(entries) = fs::read_dir(helpers_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            let name = p
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            if name.starts_with('.') {
                continue;
            }
            let is_orphan = !matches_installed_app(&name, &app_tokens);
            let path_str = p.to_string_lossy().to_string();
            let friendly = name
                .strip_prefix("com.")
                .or_else(|| name.strip_prefix("org."))
                .unwrap_or(&name)
                .replace('.', " ");
            items.push(BackgroundExtensionItem {
                id: format!("helper-{}", path_str),
                kind: "privileged_helper".to_string(),
                name: capitalize_words(&friendly),
                identifier: name,
                path: Some(path_str),
                status: "Root Helper Tool".to_string(),
                is_orphan,
                can_delete: true,
            });
        }
    }

    // 3. System / Network Extensions (systemextensionsctl list)
    if let Ok(out) = Command::new("/usr/bin/systemextensionsctl")
        .arg("list")
        .output()
    {
        if out.status.success() {
            let text = String::from_utf8_lossy(&out.stdout);
            for raw_line in text.lines() {
                let line = raw_line.trim();
                // Active rows start with `*` or `enabled` flags followed by teamID and bundleID
                if !line.starts_with('*') {
                    continue;
                }
                let cols: Vec<&str> = line.split_whitespace().collect();
                if cols.len() < 5 {
                    continue;
                }
                // Typical format: *  *  TEAMID  bundle.id (ver)  Display Name  [activated enabled]
                let bundle_id = cols[3].to_string();
                let state = line
                    .rfind('[')
                    .map(|idx| line[idx..].trim_matches(|c| c == '[' || c == ']').to_string())
                    .unwrap_or_else(|| "activated".to_string());
                let is_orphan = !matches_installed_app(&bundle_id, &app_tokens);

                let friendly = bundle_id
                    .strip_prefix("com.")
                    .or_else(|| bundle_id.strip_prefix("ch."))
                    .or_else(|| bundle_id.strip_prefix("org."))
                    .unwrap_or(&bundle_id)
                    .replace('.', " ");

                items.push(BackgroundExtensionItem {
                    id: format!("sysext-{}", bundle_id),
                    kind: "network_extension".to_string(),
                    name: capitalize_words(&friendly),
                    identifier: bundle_id,
                    path: None,
                    status: state,
                    is_orphan,
                    can_delete: false, // Protected by SIP; managed via macOS System Settings
                });
            }
        }
    }

    items.sort_by(|a, b| b.is_orphan.cmp(&a.is_orphan).then(a.name.cmp(&b.name)));
    items
}

pub fn remove_background_extension(path_str: &str) -> Result<(), String> {
    let path = Path::new(path_str);
    let parent = path
        .parent()
        .ok_or_else(|| "Invalid extension path".to_string())?;

    let allowed = parent == Path::new("/Library/Audio/Plug-Ins/HAL")
        || parent == Path::new("/Library/PrivilegedHelperTools");
    if !allowed {
        return Err(format!(
            "Safety guard: Refusing to delete path outside HAL/PrivilegedHelperTools: {}",
            path_str
        ));
    }

    if !path.exists() && !path.is_symlink() {
        return Ok(());
    }

    let is_hal = parent == Path::new("/Library/Audio/Plug-Ins/HAL");
    match delete_path(path_str, false) {
        Ok(()) => Ok(()),
        Err(e) if e.to_lowercase().contains("permission denied") => {
            let cmd = if is_hal {
                format!(
                    "/bin/rm -rf {} && /usr/bin/killall coreaudiod 2>/dev/null || true",
                    shell_quote(path_str)
                )
            } else {
                format!("/bin/rm -rf {}", shell_quote(path_str))
            };
            run_admin_shell(&cmd)
        }
        Err(e) => Err(e),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_extract_program_path_from_xml() {
        let xml_prog = r#"<plist><dict><key>Label</key><string>com.foo.bar</string><key>Program</key><string>/Applications/Foo.app/Contents/MacOS/Foo</string></dict></plist>"#;
        assert_eq!(
            extract_program_path_from_xml(xml_prog),
            Some("/Applications/Foo.app/Contents/MacOS/Foo".to_string())
        );

        let xml_args = r#"<plist><dict><key>ProgramArguments</key><array><string>/usr/local/bin/myagent</string><string>--daemon</string></array></dict></plist>"#;
        assert_eq!(
            extract_program_path_from_xml(xml_args),
            Some("/usr/local/bin/myagent".to_string())
        );
    }

    #[test]
    fn test_parse_launchctl_list() {
        let sample = "PID\tStatus\tLabel\n-\t78\tus.zoom.updater\n5931\t0\tsh.brew.postgresql@15\n";
        let map = parse_launchctl_list(sample);
        assert_eq!(map.get("us.zoom.updater"), Some(&(false, Some(78))));
        assert_eq!(map.get("sh.brew.postgresql@15"), Some(&(true, Some(0))));
    }
}
