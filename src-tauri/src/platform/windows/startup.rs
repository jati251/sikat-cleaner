use crate::core::fs_utils::{delete_path, normalize_path};
use crate::core::process::{ps_quote, silent_command};
use crate::models::{BackgroundExtensionItem, BackgroundServiceItem, StartupItem};
use crate::platform::windows::parse_json_array;
use crate::platform::windows::safety::run_admin_command;
use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};

const ALLOWED_RUN_HIVES: &[&str] = &[
    "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
    "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
    "HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run",
];

fn windows_startup_dirs() -> Vec<(PathBuf, &'static str)> {
    let mut dirs_vec: Vec<(PathBuf, &'static str)> = Vec::new();
    if let Some(roaming) = dirs::config_dir() {
        dirs_vec.push((
            roaming.join("Microsoft\\Windows\\Start Menu\\Programs\\Startup"),
            "User",
        ));
    }
    let program_data =
        std::env::var("ProgramData").unwrap_or_else(|_| "C:\\ProgramData".to_string());
    dirs_vec.push((
        PathBuf::from(program_data).join("Microsoft\\Windows\\Start Menu\\Programs\\Startup"),
        "System",
    ));
    dirs_vec
}

fn is_path_in_startup_folder(path: &Path) -> bool {
    if !path.is_absolute()
        || path
            .components()
            .any(|c| matches!(c, Component::ParentDir))
    {
        return false;
    }
    let norm = normalize_path(path);
    let norm_lower = norm.to_string_lossy().to_ascii_lowercase();
    windows_startup_dirs().into_iter().any(|(dir, _)| {
        let dir_lower = normalize_path(&dir).to_string_lossy().to_ascii_lowercase();
        let prefix = format!("{}\\", dir_lower.trim_end_matches('\\'));
        norm_lower.starts_with(&prefix)
    })
}

fn extract_exe_from_command(raw_cmd: &str) -> Option<String> {
    let trimmed = raw_cmd.trim();
    if trimmed.is_empty() {
        return None;
    }
    if let Some(rest) = trimmed.strip_prefix('"') {
        let end = rest.find('"')?;
        let candidate = rest[..end].trim();
        if !candidate.is_empty() {
            return Some(candidate.to_string());
        }
    }
    // Look for .exe boundary using ASCII lowercase so byte indices always match `trimmed`.
    let lower = trimmed.to_ascii_lowercase();
    if let Some(idx) = lower.find(".exe") {
        return Some(trimmed[..idx + 4].trim().to_string());
    }
    trimmed.split_whitespace().next().map(|s| s.to_string())
}

fn expand_windows_env(raw: &str) -> String {
    let mut out = raw.to_string();
    for var in [
        "LOCALAPPDATA",
        "APPDATA",
        "ProgramFiles",
        "ProgramFiles(x86)",
        "CommonProgramFiles",
        "ProgramData",
        "SystemDrive",
        "SystemRoot",
        "WINDIR",
        "USERPROFILE",
    ] {
        if let Ok(val) = std::env::var(var) {
            let needle_lower = format!("%{}%", var.to_ascii_lowercase());
            // Guard against infinite loop if an env value references its own %VAR% token
            if val.to_ascii_lowercase().contains(&needle_lower) {
                continue;
            }
            let mut search_from = 0;
            while let Some(rel_pos) = out[search_from..].to_ascii_lowercase().find(&needle_lower) {
                let pos = search_from + rel_pos;
                out.replace_range(pos..pos + needle_lower.len(), &val);
                search_from = pos + val.len();
            }
        }
    }
    out
}

fn check_windows_binary_orphan(program_path: Option<&str>) -> bool {
    let Some(prog) = program_path else {
        return false;
    };
    let expanded = expand_windows_env(prog);
    let lower = expanded.to_lowercase();
    if lower.starts_with("cmd")
        || lower.starts_with("powershell")
        || lower.starts_with("rundll32")
        || lower.starts_with("wscript")
        || lower.starts_with("mshta")
        || !expanded.contains('\\')
    {
        return false;
    }
    !Path::new(&expanded).exists()
}

pub fn scan_startup_items() -> Vec<StartupItem> {
    let mut items = Vec::new();

    // 1. Registry Run keys (HKCU & HKLM) + StartupApproved state
    let script = r#"
$sources = @(
  @{ Path = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; Approved = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'; Scope = 'User'; Hive = 'HKCU\Software\Microsoft\Windows\CurrentVersion\Run' },
  @{ Path = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run'; Approved = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'; Scope = 'System'; Hive = 'HKLM\Software\Microsoft\Windows\CurrentVersion\Run' },
  @{ Path = 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run'; Approved = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run32'; Scope = 'System'; Hive = 'HKLM\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run' }
)
$runningNames = @(Get-Process -ErrorAction SilentlyContinue | Select-Object -ExpandProperty ProcessName -Unique)
$out = @()
foreach ($src in $sources) {
  if (-not (Test-Path $src.Path)) { continue }
  $props = Get-ItemProperty -Path $src.Path -ErrorAction SilentlyContinue
  $approved = if (Test-Path $src.Approved) { Get-ItemProperty -Path $src.Approved -ErrorAction SilentlyContinue } else { $null }
  foreach ($p in $props.PSObject.Properties) {
    if ($p.Name -in @('PSPath','PSParentPath','PSChildName','PSDrive','PSProvider')) { continue }
    $enabled = $true
    if ($approved -and $approved.PSObject.Properties[$p.Name]) {
      $bytes = $approved.$($p.Name)
      if ($bytes -is [byte[]] -and $bytes.Length -gt 0) {
        $enabled = ($bytes[0] -eq 2 -or $bytes[0] -eq 6)
      }
    }
    $exeName = ''
    try {
      $rawVal = ([string]$p.Value).Trim()
      if ($rawVal.StartsWith('"') -and $rawVal.IndexOf('"', 1) -gt 1) {
        $exeToken = $rawVal.Substring(1, $rawVal.IndexOf('"', 1) - 1)
      } else {
        $exeToken = ($rawVal -split '\s+', 2)[0]
      }
      $exeName = [System.IO.Path]::GetFileNameWithoutExtension($exeToken)
    } catch { $exeName = '' }
    $out += [PSCustomObject]@{
      Name = [string]$p.Name
      Command = [string]$p.Value
      Scope = $src.Scope
      Hive = $src.Hive
      Enabled = $enabled
      Running = ($exeName -ne '' -and ($runningNames -contains $exeName))
    }
  }
}
@($out) | ConvertTo-Json -Compress -Depth 2
"#;

    if let Ok(o) = silent_command("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .output()
    {
        if o.status.success() {
            let text = String::from_utf8_lossy(&o.stdout);
            for val in parse_json_array(&text) {
                let name = val
                    .get("Name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let cmd = val
                    .get("Command")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let scope = val
                    .get("Scope")
                    .and_then(|v| v.as_str())
                    .unwrap_or("User")
                    .to_string();
                let hive = val
                    .get("Hive")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let is_enabled = val.get("Enabled").and_then(|v| v.as_bool()).unwrap_or(true);
                let is_running = val
                    .get("Running")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);

                if name.is_empty() {
                    continue;
                }

                let program_path = extract_exe_from_command(&cmd);
                let is_orphan = check_windows_binary_orphan(program_path.as_deref());
                let reg_id_path = format!("reg:{}::{}", hive, name);

                items.push(StartupItem {
                    id: format!("startup-{}", reg_id_path),
                    name: name.clone(),
                    path: reg_id_path,
                    label: hive,
                    scope,
                    source_kind: "registry_run".to_string(),
                    is_enabled,
                    program_path,
                    is_orphan,
                    is_running,
                    last_exit_status: None,
                });
            }
        }
    }

    // 2. Startup Folder shortcuts (User & All Users)
    let startup_dirs = windows_startup_dirs();

    for (dir, scope) in startup_dirs {
        if !dir.is_dir() {
            continue;
        }
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                let fname = entry.file_name().to_string_lossy().to_string();
                let lower = fname.to_lowercase();
                if lower == "desktop.ini" || lower.starts_with('.') {
                    continue;
                }
                let is_disabled = lower.ends_with(".disabled");
                let display = fname
                    .trim_end_matches(".disabled")
                    .trim_end_matches(".lnk")
                    .trim_end_matches(".LNK")
                    .to_string();
                let path_str = p.to_string_lossy().to_string();
                items.push(StartupItem {
                    id: format!("startup-folder-{}", path_str),
                    name: display,
                    path: path_str,
                    label: format!("Startup Folder ({})", scope),
                    scope: scope.to_string(),
                    source_kind: "startup_folder".to_string(),
                    is_enabled: !is_disabled,
                    program_path: None,
                    is_orphan: false,
                    is_running: false,
                    last_exit_status: None,
                });
            }
        }
    }

    items.sort_by_key(|a| a.name.to_lowercase());
    items
}

fn parse_reg_startup_path(path_str: &str) -> Option<(&str, &str, bool)> {
    let rest = path_str.strip_prefix("reg:")?;
    let (hive_path, value_name) = rest.split_once("::")?;
    if value_name.trim().is_empty() {
        return None;
    }
    if !ALLOWED_RUN_HIVES
        .iter()
        .any(|allowed| hive_path.eq_ignore_ascii_case(allowed))
    {
        return None;
    }
    let is_system = hive_path.to_ascii_uppercase().starts_with("HKLM\\");
    Some((hive_path, value_name, is_system))
}

pub fn toggle_startup_item(path_str: &str, enable: bool) -> Result<(), String> {
    if let Some((hive_path, value_name, is_system)) = parse_reg_startup_path(path_str) {
        let approved_key = if hive_path.contains("WOW6432Node") {
            "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run32"
        } else if is_system {
            "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run"
        } else {
            "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run"
        };

        let bytes = if enable {
            "0x02,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00"
        } else {
            "0x03,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00"
        };

        let script = format!(
            "if (-not (Test-Path {k})) {{ New-Item -Path {k} -Force | Out-Null }}; Set-ItemProperty -Path {k} -Name {n} -Value ([byte[]]@({b})) -Type Binary",
            k = ps_quote(approved_key),
            n = ps_quote(value_name),
            b = bytes
        );

        if is_system {
            run_admin_command(&script)?;
        } else {
            let out = silent_command("powershell.exe")
                .args(["-NoProfile", "-NonInteractive", "-Command", &script])
                .output()
                .map_err(|e| e.to_string())?;
            if !out.status.success() {
                return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
            }
        }
        return Ok(());
    }

    // Startup folder file toggle (.lnk <-> .lnk.disabled)
    let path = Path::new(path_str);
    if !is_path_in_startup_folder(path) {
        return Err("Safety guard: Startup item path is outside Windows Startup folders.".to_string());
    }
    if !path.exists() {
        return Err("Startup item file not found.".to_string());
    }
    if enable {
        if let Some(active) = path_str.strip_suffix(".disabled") {
            fs::rename(path, active).map_err(|e| e.to_string())?;
        }
    } else if !path_str.ends_with(".disabled") {
        let disabled = format!("{}.disabled", path_str);
        fs::rename(path, &disabled).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn remove_startup_item(path_str: &str) -> Result<(), String> {
    if let Some((hive_path, value_name, is_system)) = parse_reg_startup_path(path_str) {
        let ps_key = hive_path
            .replacen("HKCU\\", "HKCU:\\", 1)
            .replacen("HKLM\\", "HKLM:\\", 1);
        let script = format!(
            "Remove-ItemProperty -Path {} -Name {} -ErrorAction Stop",
            ps_quote(&ps_key),
            ps_quote(value_name)
        );
        if is_system {
            run_admin_command(&script)?;
        } else {
            let out = silent_command("powershell.exe")
                .args(["-NoProfile", "-NonInteractive", "-Command", &script])
                .output()
                .map_err(|e| e.to_string())?;
            if !out.status.success() {
                return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
            }
        }
        return Ok(());
    }

    if path_str.starts_with("reg:") {
        return Err("Safety guard: Unrecognized or disallowed Windows Run registry key.".to_string());
    }

    let path = Path::new(path_str);
    if !is_path_in_startup_folder(path) {
        return Err("Safety guard: Refusing to remove file outside Windows Startup folders.".to_string());
    }

    delete_path(path_str, false)
}

/// Scan third-party & developer background Windows Services (databases, containers, dev runtimes).
pub fn scan_background_services() -> Vec<BackgroundServiceItem> {
    let script = r#"
$patterns = @('postgres','mysql','mariadb','mongo','redis','docker','mssql','sqlserver','apache','nginx','rabbitmq','elastic','ollama','tailscale','wireguard','sshd','wsl','jenkins','gitlab','xampp','wamp','vmware','vbox')
$svcs = Get-CimInstance Win32_Service -ErrorAction SilentlyContinue | Where-Object {
  $n = ($_.Name + ' ' + $_.DisplayName).ToLower()
  $matched = $false
  foreach ($p in $patterns) { if ($n.Contains($p)) { $matched = $true; break } }
  $matched
} | ForEach-Object {
  [PSCustomObject]@{
    Name = [string]$_.Name
    DisplayName = [string]$_.DisplayName
    Status = [string]$_.State
    User = if ($_.StartName) { [string]$_.StartName } else { '' }
    PathName = if ($_.PathName) { [string]$_.PathName } else { '' }
    IsRunning = ($_.State -eq 'Running')
  }
}
@($svcs) | ConvertTo-Json -Compress -Depth 2
"#;

    let out = match silent_command("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .output()
    {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).to_string(),
        _ => return Vec::new(),
    };

    let mut services: Vec<BackgroundServiceItem> = parse_json_array(&out)
        .into_iter()
        .filter_map(|val| {
            let name = val.get("Name")?.as_str()?.to_string();
            let display_name = val
                .get("DisplayName")
                .and_then(|v| v.as_str())
                .unwrap_or(&name)
                .to_string();
            let status = val
                .get("Status")
                .and_then(|v| v.as_str())
                .unwrap_or("Stopped")
                .to_string();
            let user = val
                .get("User")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string());
            let config_path = val
                .get("PathName")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string());
            let is_running = val
                .get("IsRunning")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);

            Some(BackgroundServiceItem {
                name,
                display_name,
                status,
                user,
                config_path,
                is_running,
                manager: "windows_service".to_string(),
            })
        })
        .collect();

    services.sort_by(|a, b| b.is_running.cmp(&a.is_running).then(a.name.cmp(&b.name)));
    services
}

pub fn toggle_background_service(name: &str, start: bool) -> Result<String, String> {
    if name.is_empty()
        || !name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.' | '$' | '@'))
    {
        return Err(format!("Invalid Windows service name: {}", name));
    }

    let action = if start {
        "Start-Service"
    } else {
        "Stop-Service -Force"
    };
    let script = format!("{} -Name {}", action, ps_quote(name));

    // Services generally require administrator elevation on Windows
    run_admin_command(&script)?;
    Ok(format!(
        "Windows service '{}' {} successfully.",
        name,
        if start { "started" } else { "stopped" }
    ))
}

/// Scan third-party Windows Scheduled Tasks (updaters, helpers, orphan background jobs).
pub fn scan_background_extensions() -> Vec<BackgroundExtensionItem> {
    let script = r#"
$tasks = Get-ScheduledTask -ErrorAction SilentlyContinue | Where-Object {
  $_.TaskPath -notlike '\Microsoft\Windows\*' -and $_.TaskPath -notlike '\Microsoft\Office\*'
} | Select-Object -First 80 | ForEach-Object {
  $exe = ''
  if ($_.Actions -and $_.Actions.Count -gt 0 -and $_.Actions[0].Execute) {
    $exe = [string]$_.Actions[0].Execute
  }
  [PSCustomObject]@{
    Name = [string]$_.TaskName
    TaskPath = [string]$_.TaskPath
    State = [string]$_.State
    Execute = $exe
  }
}
@($tasks) | ConvertTo-Json -Compress -Depth 2
"#;

    let out = match silent_command("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .output()
    {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).to_string(),
        _ => return Vec::new(),
    };

    let mut seen = HashSet::new();
    let mut items: Vec<BackgroundExtensionItem> = parse_json_array(&out)
        .into_iter()
        .filter_map(|val| {
            let name = val.get("Name")?.as_str()?.to_string();
            let task_path = val
                .get("TaskPath")
                .and_then(|v| v.as_str())
                .unwrap_or("\\")
                .to_string();
            let state = val
                .get("State")
                .and_then(|v| v.as_str())
                .unwrap_or("Ready")
                .to_string();
            let execute = val
                .get("Execute")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .trim_matches('"')
                .to_string();

            let full_id = format!("{}{}", task_path, name);
            if !seen.insert(full_id.clone()) {
                return None;
            }

            let is_orphan = if execute.is_empty() {
                false
            } else {
                check_windows_binary_orphan(Some(&execute))
            };

            Some(BackgroundExtensionItem {
                id: format!("task-{}", full_id),
                kind: "scheduled_task".to_string(),
                name,
                identifier: full_id.clone(),
                path: Some(format!("task:{}", full_id)),
                status: state,
                is_orphan,
                can_delete: true,
            })
        })
        .collect();

    items.sort_by(|a, b| b.is_orphan.cmp(&a.is_orphan).then(a.name.cmp(&b.name)));
    items
}

pub fn remove_background_extension(path_str: &str) -> Result<(), String> {
    let full_task = path_str.strip_prefix("task:").ok_or_else(|| {
        format!(
            "Safety guard: Refusing to remove non-scheduled-task entry: {}",
            path_str
        )
    })?;

    let full_lower = full_task.to_ascii_lowercase();
    if full_lower.starts_with("\\microsoft\\windows\\")
        || full_lower.starts_with("\\microsoft\\office\\")
    {
        return Err("Safety guard: Cannot remove core Microsoft/Windows scheduled tasks.".to_string());
    }

    let (task_path, task_name) = match full_task.rfind('\\') {
        Some(idx) => (&full_task[..=idx], &full_task[idx + 1..]),
        None => ("\\", full_task),
    };

    let script = format!(
        "Unregister-ScheduledTask -TaskPath {} -TaskName {} -Confirm:$false -ErrorAction Stop",
        ps_quote(task_path),
        ps_quote(task_name)
    );

    run_admin_command(&script).map(|_| ())
}
