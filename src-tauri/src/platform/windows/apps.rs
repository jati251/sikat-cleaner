use crate::core::fs_utils::{
    delete_path, get_path_size, is_safe_single_segment, is_safe_to_delete,
};
use crate::core::process::silent_command;
use crate::core::scan_summary::build_summary;
use crate::models::{AppItem, CleanItem, ScanSummary};
use crate::platform::windows::parse_json_array;
use rayon::prelude::*;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

fn is_safe_windows_segment(s: &str) -> bool {
    is_safe_single_segment(s) && !s.contains(':')
}

fn find_windows_app_leftovers(name: &str, publisher: Option<&str>) -> (Vec<String>, u64) {
    let mut paths = Vec::new();
    let mut total_size: u64 = 0;

    let local = dirs::data_local_dir();
    let roaming = dirs::config_dir();

    // Never touch broad vendor folders like "Microsoft", "Windows", "Google", etc.
    let blocked_names = [
        "microsoft",
        "windows",
        "microsoft corporation",
        "packages",
        "temp",
        "programs",
        "common files",
        "system32",
        "drivers",
        "sikat cleaner",
    ];

    let mut candidates: Vec<PathBuf> = Vec::new();
    let clean_name = name.trim();
    if is_safe_windows_segment(clean_name)
        && !blocked_names.contains(&clean_name.to_lowercase().as_str())
    {
        if let Some(ref l) = local {
            candidates.push(l.join(clean_name));
        }
        if let Some(ref r) = roaming {
            candidates.push(r.join(clean_name));
        }
    }

    if let Some(pub_str) = publisher.map(str::trim) {
        if is_safe_windows_segment(pub_str)
            && is_safe_windows_segment(clean_name)
            && !blocked_names.contains(&pub_str.to_lowercase().as_str())
        {
            if let Some(ref l) = local {
                candidates.push(l.join(pub_str).join(clean_name));
            }
            if let Some(ref r) = roaming {
                candidates.push(r.join(pub_str).join(clean_name));
            }
        }
    }

    for candidate in &candidates {
        if candidate.exists() && candidate.is_dir() {
            let path_str = candidate.to_string_lossy().to_string();
            if is_safe_to_delete(&path_str) && !paths.contains(&path_str) {
                let size = get_path_size(candidate);
                if size > 0 {
                    paths.push(path_str);
                    total_size = total_size.saturating_add(size);
                }
            }
        }
    }

    (paths, total_size)
}

struct RawRegistryApp {
    key_name: String,
    name: String,
    version: String,
    publisher: String,
    install_loc: String,
    uninstall_cmd: String,
    est_size_kb: u64,
}

fn fetch_installed_app_registry_entries() -> Vec<RawRegistryApp> {
    let script = r#"
$roots = @(
  'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
$items = foreach ($root in $roots) {
  Get-ItemProperty -Path $root -ErrorAction SilentlyContinue | Where-Object {
    $_.DisplayName -and -not $_.SystemComponent -and -not $_.ParentKeyName -and ($_.UninstallString -or $_.QuietUninstallString)
  } | ForEach-Object {
    [PSCustomObject]@{
      KeyName = $_.PSChildName
      Name = [string]$_.DisplayName
      Version = if ($_.DisplayVersion) { [string]$_.DisplayVersion } else { '1.0' }
      Publisher = if ($_.Publisher) { [string]$_.Publisher } else { '' }
      InstallLocation = if ($_.InstallLocation) { [string]$_.InstallLocation } else { '' }
      UninstallString = if ($_.UninstallString) { [string]$_.UninstallString } else { [string]$_.QuietUninstallString }
      EstimatedSizeKB = if ($_.EstimatedSize) { [int64]$_.EstimatedSize } else { 0 }
    }
  }
}
@($items) | ConvertTo-Json -Compress -Depth 2
"#;

    let out = match silent_command("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .output()
    {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).to_string(),
        _ => return Vec::new(),
    };

    let raw_items = parse_json_array(&out);
    let mut seen_names: HashSet<String> = HashSet::new();
    let mut unique: Vec<RawRegistryApp> = Vec::new();

    for val in raw_items {
        let name = val
            .get("Name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if name.is_empty() {
            continue;
        }
        let lower = name.to_lowercase();
        // Skip Windows hotfixes, runtimes, and Sikat Cleaner itself
        if lower.contains("security update")
            || lower.contains("update for microsoft")
            || lower.contains("visual c++")
            || lower.contains("sikat cleaner")
            || !seen_names.insert(lower)
        {
            continue;
        }

        unique.push(RawRegistryApp {
            key_name: val
                .get("KeyName")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            name,
            version: val
                .get("Version")
                .and_then(|v| v.as_str())
                .unwrap_or("1.0")
                .to_string(),
            publisher: val
                .get("Publisher")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string(),
            install_loc: val
                .get("InstallLocation")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .trim_matches('"')
                .to_string(),
            uninstall_cmd: val
                .get("UninstallString")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string(),
            est_size_kb: val
                .get("EstimatedSizeKB")
                .and_then(|v| v.as_u64())
                .unwrap_or(0),
        });
    }

    unique
}

pub fn scan_applications() -> Vec<AppItem> {
    let unique = fetch_installed_app_registry_entries();

    let mut apps: Vec<AppItem> = unique
        .into_par_iter()
        .map(|raw| {
            let app_size = if !raw.install_loc.is_empty() && Path::new(&raw.install_loc).is_dir() {
                let measured = get_path_size(&raw.install_loc);
                if measured > 0 {
                    measured
                } else {
                    raw.est_size_kb.saturating_mul(1024)
                }
            } else {
                raw.est_size_kb.saturating_mul(1024)
            };

            let pub_opt = if raw.publisher.is_empty() {
                None
            } else {
                Some(raw.publisher.as_str())
            };
            let (leftover_paths, leftovers_size) = find_windows_app_leftovers(&raw.name, pub_opt);

            let bundle_id = raw.key_name.clone();

            let app_path = if !raw.install_loc.is_empty() {
                raw.install_loc
            } else {
                raw.uninstall_cmd.clone()
            };

            AppItem {
                id: format!("app-win-{}", raw.key_name),
                name: raw.name,
                bundle_id,
                app_path,
                app_size,
                leftovers_size,
                total_size: app_size.saturating_add(leftovers_size),
                leftover_paths,
                version: raw.version,
                publisher: if raw.publisher.is_empty() {
                    None
                } else {
                    Some(raw.publisher)
                },
                uninstall_command: if raw.uninstall_cmd.is_empty() {
                    None
                } else {
                    Some(raw.uninstall_cmd)
                },
                icon: None,
            }
        })
        .collect();

    apps.sort_by_key(|a| a.name.to_lowercase());
    apps
}

fn split_windows_command_line(cmd: &str) -> (String, String) {
    let trimmed = cmd.trim();
    if let Some(rest) = trimmed.strip_prefix('"') {
        if let Some(end_quote) = rest.find('"') {
            return (
                rest[..end_quote].trim().to_string(),
                rest[end_quote + 1..].trim().to_string(),
            );
        }
    }
    let lower = trimmed.to_ascii_lowercase();
    for ext in [".exe", ".msi", ".bat", ".cmd"] {
        if let Some(idx) = lower.find(ext) {
            let split_at = idx + ext.len();
            if split_at == trimmed.len()
                || trimmed[split_at..].starts_with(char::is_whitespace)
            {
                return (
                    trimmed[..split_at].trim().to_string(),
                    trimmed[split_at..].trim().to_string(),
                );
            }
        }
    }
    match trimmed.split_once(char::is_whitespace) {
        Some((exe, args)) => (exe.trim().to_string(), args.trim().to_string()),
        None => (trimmed.to_string(), String::new()),
    }
}

pub fn uninstall_app(
    _app_path: &str,
    leftover_paths: &[String],
    uninstall_command: Option<&str>,
) -> Result<(), String> {
    let requested_cmd = uninstall_command
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            "No registered Windows uninstaller command found for this application. Uninstall via Windows Settings → Installed Apps.".to_string()
        })?;

    // Verify the uninstall command exists in the Windows Uninstall registry keys before executing
    // so an untrusted IPC payload cannot execute arbitrary shell commands.
    let registered_entries = fetch_installed_app_registry_entries();
    let verified_cmd = registered_entries
        .iter()
        .find(|entry| entry.uninstall_cmd.eq_ignore_ascii_case(requested_cmd))
        .map(|entry| entry.uninstall_cmd.as_str())
        .ok_or_else(|| {
            "Safety guard: Uninstaller command does not match any registered Windows application."
                .to_string()
        })?;

    // Split verified uninstall command into executable and arguments so UAC-requiring
    // installers and MsiExec commands launch cleanly via ShellExecute (Start-Process).
    let (exe_path, raw_args) = split_windows_command_line(verified_cmd);
    let normalized_args = if exe_path.to_ascii_lowercase().contains("msiexec") {
        raw_args.replacen("/I{", "/X{", 1).replacen("/i{", "/X{", 1)
    } else {
        raw_args
    };

    let ps_launch = if normalized_args.is_empty() {
        format!(
            "$p = Start-Process -FilePath {} -Wait -PassThru; exit $p.ExitCode",
            crate::core::process::ps_quote(&exe_path)
        )
    } else {
        format!(
            "$p = Start-Process -FilePath {} -ArgumentList {} -Wait -PassThru; exit $p.ExitCode",
            crate::core::process::ps_quote(&exe_path),
            crate::core::process::ps_quote(&normalized_args)
        )
    };

    let status = silent_command("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", &ps_launch])
        .status()
        .map_err(|e| format!("Failed to launch Windows uninstaller: {}", e))?;

    if !status.success() {
        return Err(format!(
            "Windows uninstaller exited with code {:?} (it may have been canceled).",
            status.code()
        ));
    }

    // Best-effort cleanup of remaining leftover folders after native uninstaller finishes
    let mut failed: Vec<String> = Vec::new();
    for p in leftover_paths {
        if Path::new(p).exists() {
            if let Err(e) = delete_path(p, false) {
                failed.push(format!("{}: {}", p, e));
            }
        }
    }

    if !failed.is_empty() {
        return Err(format!(
            "Application uninstalled, but {} leftover folder(s) were locked: {}",
            failed.len(),
            failed.into_iter().take(2).collect::<Vec<_>>().join("; ")
        ));
    }

    Ok(())
}

pub fn reset_app(leftover_paths: &[String]) -> Result<u64, String> {
    let mut reclaimed: u64 = 0;
    let mut failed: Vec<String> = Vec::new();

    for p in leftover_paths {
        let before = get_path_size(p);
        match delete_path(p, false) {
            Ok(_) => {
                let after = get_path_size(p);
                reclaimed = reclaimed.saturating_add(before.saturating_sub(after));
            }
            Err(e) => failed.push(format!("{}: {}", p, e)),
        }
    }

    if !failed.is_empty() {
        return Err(format!(
            "Reset completed with {} skipped item(s): {}",
            failed.len(),
            failed.into_iter().take(2).collect::<Vec<_>>().join("; ")
        ));
    }

    Ok(reclaimed)
}

pub fn scan_orphaned_leftovers() -> ScanSummary {
    // Query lightweight registry metadata only — avoids recursively measuring every installed app folder.
    let installed_apps = fetch_installed_app_registry_entries();
    let mut installed_tokens: HashSet<String> = HashSet::new();

    for app in &installed_apps {
        let norm_name: String = app
            .name
            .to_lowercase()
            .chars()
            .filter(|c| c.is_ascii_alphanumeric())
            .collect();
        if norm_name.len() >= 3 {
            installed_tokens.insert(norm_name);
        }
        for word in app.name.to_lowercase().split_whitespace() {
            let w: String = word.chars().filter(|c| c.is_ascii_alphanumeric()).collect();
            if w.len() >= 4 {
                installed_tokens.insert(w);
            }
        }
        if !app.publisher.is_empty() {
            let pub_name = &app.publisher;
            let p_norm: String = pub_name
                .to_lowercase()
                .chars()
                .filter(|c| c.is_ascii_alphanumeric())
                .collect();
            if p_norm.len() >= 3 {
                installed_tokens.insert(p_norm);
            }
            if let Some(first) = pub_name.split_whitespace().next() {
                let f: String = first
                    .to_lowercase()
                    .chars()
                    .filter(|c| c.is_ascii_alphanumeric())
                    .collect();
                if f.len() >= 4 {
                    installed_tokens.insert(f);
                }
            }
        }
    }

    // Never flag Windows, Microsoft, system, browser, or dev runtime AppData folders as orphans
    let protected_appdata_names = [
        "microsoft",
        "windows",
        "packages",
        "temp",
        "programs",
        "crashdumps",
        "d3dscache",
        "fontcache",
        "elevateddiagnostics",
        "connecteddevicesplatform",
        "comms",
        "diagnostics",
        "iconcache",
        "publishers",
        "squirreltemp",
        "nvidia",
        "amd",
        "intel",
        "google",
        "mozilla",
        "bravesoftware",
        "jetbrains",
        "pnpm",
        "pnpm-cache",
        "npm-cache",
        "yarn",
        "pip",
        "uv",
        "go-build",
        "nuget",
        "android",
        "ms-playwright",
        "cypress",
        "electron",
        "code",
        "cursor",
        "fnm",
        "nvm",
        "docker",
        "github",
        "git",
        "ssh",
        "com.cekcok.sikat",
        "sikat cleaner",
    ];

    let mut scan_roots: Vec<(PathBuf, &'static str)> = Vec::new();
    if let Some(local) = dirs::data_local_dir() {
        scan_roots.push((local, "Orphaned Local AppData"));
    }
    if let Some(roaming) = dirs::config_dir() {
        scan_roots.push((roaming, "Orphaned Roaming AppData"));
    }

    let mut candidates: Vec<(PathBuf, String, &'static str)> = Vec::new();
    for (root, category) in scan_roots {
        if let Ok(entries) = fs::read_dir(&root) {
            for entry in entries.flatten() {
                let path = entry.path();
                if !path.is_dir() {
                    continue;
                }
                let name = entry.file_name().to_string_lossy().to_string();
                let lower = name.to_lowercase();
                if lower.starts_with('.') || lower.starts_with('{') {
                    continue;
                }
                if protected_appdata_names.iter().any(|p| lower == *p || lower.starts_with(&format!("{} ", p))) {
                    continue;
                }

                let norm: String = lower
                    .chars()
                    .filter(|c| c.is_ascii_alphanumeric())
                    .collect();
                if norm.len() < 4 {
                    continue;
                }

                let matched = installed_tokens
                    .iter()
                    .any(|tok| tok == &norm || (tok.len() >= 5 && (norm.contains(tok) || tok.contains(&norm))));

                if !matched {
                    candidates.push((path, name, category));
                }
            }
        }
    }

    let items: Vec<CleanItem> = candidates
        .into_par_iter()
        .filter_map(|(path, name, category)| {
            let path_str = path.to_string_lossy().to_string();
            if !is_safe_to_delete(&path_str) {
                return None;
            }
            let size = get_path_size(&path);
            if size < 1024 * 1024 {
                // Only surface meaningful orphans >= 1 MB on Windows
                return None;
            }
            Some(CleanItem {
                id: format!("orphan-win-{}", path_str),
                title: name.clone(),
                category: category.to_string(),
                path: path_str,
                size_bytes: size,
                is_safe_to_delete: false, // Require review on Windows AppData
                description: format!(
                    "No matching installed app found for {} ({}) — review before deleting",
                    name, category
                ),
                icon: Some("package".to_string()),
            })
        })
        .collect();

    build_summary(items)
}
