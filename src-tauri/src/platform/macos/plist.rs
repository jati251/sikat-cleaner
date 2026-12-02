use crate::core::process::silent_command;
use std::fs;
use std::path::Path;

/// Extract a `<string>` value for a given `<key>` from an XML plist string.
pub fn extract_plist_string_from_xml(content: &str, key: &str) -> Option<String> {
    let key_tag = format!("<key>{}</key>", key);
    let pos = content.find(&key_tag)?;
    let remainder = &content[pos + key_tag.len()..];
    let str_start = remainder.find("<string>")?;
    let val_start = str_start + "<string>".len();
    let str_end = remainder[val_start..].find("</string>")?;
    Some(remainder[val_start..val_start + str_end].trim().to_string())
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
