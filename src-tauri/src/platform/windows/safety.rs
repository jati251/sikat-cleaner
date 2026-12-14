use crate::core::fs_utils::normalize_path;
use crate::core::process::{ps_quote, silent_command};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub const RECYCLE_BIN_SENTINEL: &str = "windows://recycle-bin";

pub fn is_virtual_clean_target(path_str: &str) -> bool {
    path_str.trim().eq_ignore_ascii_case(RECYCLE_BIN_SENTINEL)
}

#[repr(C)]
struct ShQueryRbInfo {
    cb_size: u32,
    i64_size: i64,
    i64_num_items: i64,
}

#[link(name = "shell32")]
extern "system" {
    fn SHQueryRecycleBinW(psz_root_path: *const u16, p_sh_query_rb_info: *mut ShQueryRbInfo)
        -> i32;
}

/// Query total Recycle Bin size across all drives natively via Win32 `SHQueryRecycleBinW`
/// (accurately includes deleted directories in <1ms without spawning PowerShell).
pub fn query_recycle_bin_size() -> u64 {
    let mut info = ShQueryRbInfo {
        cb_size: std::mem::size_of::<ShQueryRbInfo>() as u32,
        i64_size: 0,
        i64_num_items: 0,
    };
    let hr = unsafe { SHQueryRecycleBinW(std::ptr::null(), &mut info) };
    if hr == 0 && info.i64_size > 0 {
        info.i64_size as u64
    } else {
        0
    }
}

pub fn virtual_target_size(path_str: &str) -> Option<u64> {
    if is_virtual_clean_target(path_str) {
        Some(query_recycle_bin_size())
    } else {
        None
    }
}

pub fn try_handle_special_delete(path_str: &str) -> Option<Result<(), String>> {
    if !is_virtual_clean_target(path_str) {
        return None;
    }

    let out = silent_command("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "Clear-RecycleBin -Force -ErrorAction SilentlyContinue",
        ])
        .output();

    Some(match out {
        Ok(o) if o.status.success() => Ok(()),
        Ok(o) => {
            let err = String::from_utf8_lossy(&o.stderr).trim().to_string();
            if err.is_empty() {
                Ok(())
            } else {
                Err(format!("Failed to empty Recycle Bin: {}", err))
            }
        }
        Err(e) => Err(format!("Failed to empty Recycle Bin: {}", e)),
    })
}

fn canonical_lower(p: &Path) -> String {
    normalize_path(p)
        .to_string_lossy()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_lowercase()
}

fn system_drive_lower() -> String {
    std::env::var("SystemDrive")
        .unwrap_or_else(|_| "C:".to_string())
        .to_lowercase()
}

fn is_whitelisted_windows_cache(lower: &str) -> bool {
    let drive = system_drive_lower();
    let allowed = [
        format!("{}\\windows\\temp", drive),
        format!("{}\\windows\\softwaredistribution\\download", drive),
        format!(
            "{}\\windows\\softwaredistribution\\deliveryoptimization\\cache",
            drive
        ),
        format!(
            "{}\\windows\\serviceprofiles\\networkservice\\appdata\\local\\microsoft\\windows\\deliveryoptimization\\cache",
            drive
        ),
        format!("{}\\programdata\\microsoft\\windows\\wer\\reportarchive", drive),
        format!("{}\\programdata\\microsoft\\windows\\wer\\reportqueue", drive),
    ];

    allowed
        .iter()
        .any(|root| lower == root.as_str() || lower.starts_with(&format!("{}\\", root)))
}

pub fn is_os_safe_to_delete(p: &Path) -> bool {
    // Disallow drive roots (e.g. C:\, D:\)
    if p.parent().is_none() {
        return false;
    }

    let lower = canonical_lower(p);
    let drive = system_drive_lower();

    if is_whitelisted_windows_cache(&lower) {
        return true;
    }

    // Disallow everything under C:\Windows (except whitelisted caches above)
    let windows_dir = format!("{}\\windows", drive);
    if lower == windows_dir || lower.starts_with(&format!("{}\\", windows_dir)) {
        return false;
    }

    // Disallow top-level system directories and critical Windows files
    let forbidden_exact = [
        drive.clone(),
        format!("{}\\users", drive),
        format!("{}\\users\\public", drive),
        format!("{}\\users\\default", drive),
        format!("{}\\program files", drive),
        format!("{}\\program files (x86)", drive),
        format!("{}\\programdata", drive),
        format!("{}\\recovery", drive),
        format!("{}\\perflogs", drive),
        format!("{}\\boot", drive),
        format!("{}\\efi", drive),
        format!("{}\\$recycle.bin", drive),
        format!("{}\\system volume information", drive),
        format!("{}\\pagefile.sys", drive),
        format!("{}\\hiberfil.sys", drive),
        format!("{}\\swapfile.sys", drive),
    ];

    if forbidden_exact.iter().any(|e| lower == *e) {
        return false;
    }

    let forbidden_prefixes = [
        format!("{}\\boot\\", drive),
        format!("{}\\efi\\", drive),
        format!("{}\\recovery\\", drive),
        format!("{}\\program files\\windows defender", drive),
        format!("{}\\programdata\\microsoft\\windows defender", drive),
    ];

    if forbidden_prefixes
        .iter()
        .any(|p| lower == p.trim_end_matches('\\') || lower.starts_with(p.as_str()))
    {
        return false;
    }

    // Disallow critical user AppData roots themselves
    if let Some(local) = dirs::data_local_dir() {
        let local_l = canonical_lower(&local);
        if lower == local_l
            || lower == format!("{}\\microsoft", local_l)
            || lower == format!("{}\\microsoft\\windows", local_l)
            || lower == format!("{}\\packages", local_l)
        {
            return false;
        }
    }
    if let Some(roaming) = dirs::config_dir() {
        let roaming_l = canonical_lower(&roaming);
        if lower == roaming_l
            || lower == format!("{}\\microsoft", roaming_l)
            || lower == format!("{}\\microsoft\\windows", roaming_l)
        {
            return false;
        }
    }

    true
}

pub fn should_empty_in_place(p: &Path) -> bool {
    let lower = canonical_lower(p);
    let drive = system_drive_lower();

    let mut in_place_dirs = vec![
        format!("{}\\windows\\temp", drive),
        format!("{}\\windows\\softwaredistribution\\download", drive),
        format!("{}\\programdata\\microsoft\\windows\\wer\\reportarchive", drive),
        format!("{}\\programdata\\microsoft\\windows\\wer\\reportqueue", drive),
    ];

    if let Some(local) = dirs::data_local_dir() {
        let local_l = canonical_lower(&local);
        in_place_dirs.push(format!("{}\\temp", local_l));
        in_place_dirs.push(format!("{}\\crashdumps", local_l));
    }

    if let Some(roaming) = dirs::config_dir() {
        let roaming_l = canonical_lower(&roaming);
        in_place_dirs.push(format!("{}\\microsoft\\windows\\recent", roaming_l));
        in_place_dirs.push(format!(
            "{}\\microsoft\\windows\\recent\\automaticdestinations",
            roaming_l
        ));
    }

    if let Ok(temp_env) = std::env::var("TEMP") {
        in_place_dirs.push(canonical_lower(Path::new(&temp_env)));
    }

    in_place_dirs.iter().any(|d| lower == *d)
}

pub fn is_admin_cleanable_system_cache(path: &Path) -> bool {
    let lower = canonical_lower(path);
    is_whitelisted_windows_cache(&lower)
}

/// Encode a PowerShell script as UTF-16LE Base64 for `-EncodedCommand` (no temp `.ps1` TOCTOU).
fn encode_powershell_utf16le_base64(script: &str) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut bytes = Vec::with_capacity(script.len() * 2);
    for unit in script.encode_utf16() {
        bytes.extend_from_slice(&unit.to_le_bytes());
    }
    let mut out = String::with_capacity((bytes.len() + 2) / 3 * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3f) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((triple >> 6) & 0x3f) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(triple & 0x3f) as usize] as char
        } else {
            '='
        });
    }
    out
}

/// Execute a PowerShell command elevated via Windows UAC (`Start-Process -Verb RunAs`),
/// passing the payload via `-EncodedCommand` (avoiding temp `.ps1` TOCTOU) and capturing output.
pub fn run_admin_command(ps_script: &str) -> Result<String, String> {
    use std::sync::atomic::{AtomicU64, Ordering};
    static COUNTER: AtomicU64 = AtomicU64::new(1);

    let seq = COUNTER.fetch_add(1, Ordering::Relaxed);
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id();
    let tmp_dir = std::env::temp_dir();
    let out_file: PathBuf = tmp_dir.join(format!("sikat_elevated_{}_{}_{}.out", pid, stamp, seq));
    let err_file: PathBuf = tmp_dir.join(format!("sikat_elevated_{}_{}_{}.err", pid, stamp, seq));

    let wrapped = format!(
        "$ErrorActionPreference = 'Stop'\n$utf8NoBom = [System.Text.UTF8Encoding]::new($false)\ntry {{\n  $global:LASTEXITCODE = 0\n  $res = & {{\n{}\n  }} 2>&1 | Out-String\n  if ($global:LASTEXITCODE -and $global:LASTEXITCODE -ne 0) {{ throw \"Command failed with exit code $global:LASTEXITCODE: $res\" }}\n  [System.IO.File]::WriteAllText({}, $res, $utf8NoBom)\n}} catch {{\n  [System.IO.File]::WriteAllText({}, $_.Exception.Message, $utf8NoBom)\n  exit 1\n}}\n",
        ps_script,
        ps_quote(&out_file.to_string_lossy()),
        ps_quote(&err_file.to_string_lossy()),
    );
    let encoded = encode_powershell_utf16le_base64(&wrapped);

    let launcher = format!(
        "try {{ $p = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile','-EncodedCommand',{}) -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode }} catch [System.ComponentModel.Win32Exception] {{ if ($_.Exception.NativeErrorCode -eq 1223) {{ exit 1223 }}; [Console]::Error.WriteLine($_.Exception.Message); exit 1 }} catch {{ if ($_.Exception.InnerException -and $_.Exception.InnerException.NativeErrorCode -eq 1223) {{ exit 1223 }}; [Console]::Error.WriteLine($_.Exception.Message); exit 1 }}",
        ps_quote(&encoded)
    );

    let res = silent_command("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", &launcher])
        .output();

    let stdout_text = fs::read_to_string(&out_file)
        .unwrap_or_default()
        .trim_start_matches('\u{feff}')
        .to_string();
    let stderr_text = fs::read_to_string(&err_file)
        .unwrap_or_default()
        .trim_start_matches('\u{feff}')
        .to_string();
    let _ = fs::remove_file(&out_file);
    let _ = fs::remove_file(&err_file);

    let output = res.map_err(|e| format!("Failed to launch UAC prompt: {}", e))?;
    if output.status.success() {
        Ok(stdout_text.trim().to_string())
    } else {
        let launch_err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        if output.status.code() == Some(1223)
            || launch_err.to_lowercase().contains("canceled by the user")
            || launch_err.contains("1223")
        {
            Err("Administrator authorization (UAC) was canceled.".to_string())
        } else if !stderr_text.trim().is_empty() {
            Err(stderr_text.trim().to_string())
        } else if !launch_err.is_empty() {
            Err(launch_err)
        } else {
            Err("Elevated Windows operation failed.".to_string())
        }
    }
}

pub fn delete_with_admin_privileges(path: &Path) -> Result<(), String> {
    let quoted = ps_quote(&path.to_string_lossy());
    let script = if should_empty_in_place(path) {
        format!(
            "Get-ChildItem -LiteralPath {} -Force -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue",
            quoted
        )
    } else {
        format!(
            "Remove-Item -LiteralPath {} -Recurse -Force -ErrorAction Stop",
            quoted
        )
    };
    run_admin_command(&script).map(|_| ())
}
