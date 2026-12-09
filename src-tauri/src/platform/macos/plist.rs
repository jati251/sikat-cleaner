use crate::core::process::silent_command;
use std::fs;
use std::path::Path;

/// Extract a `<string>` value immediately following `<key>...</key>` from an XML plist string.
pub fn extract_plist_string_from_xml(content: &str, key: &str) -> Option<String> {
    let key_tag = format!("<key>{}</key>", key);
    let pos = content.find(&key_tag)?;
    let remainder = content[pos + key_tag.len()..].trim_start();
    let after_open = remainder.strip_prefix("<string>")?;
    let str_end = after_open.find("</string>")?;
    let raw = after_open[..str_end].trim();
    Some(
        raw.replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace("&apos;", "'"),
    )
}

/// Read an XML or binary macOS plist file as XML text.
pub fn read_plist_as_xml(path: &Path) -> Option<String> {
    if let Ok(content) = fs::read_to_string(path) {
        if content.contains("<plist") {
            return Some(content);
        }
    }

    let output = silent_command("/usr/bin/plutil")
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
