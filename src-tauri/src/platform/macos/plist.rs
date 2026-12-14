use std::path::Path;

/// Parse any XML or binary macOS `.plist` file directly in-process using the native `plist` crate
/// (zero `/usr/bin/plutil` subprocess overhead).
pub fn read_plist_dict(path: &Path) -> Option<plist::Dictionary> {
    plist::Value::from_file(path)
        .ok()
        .and_then(|v| v.into_dictionary())
}

/// Extract a `<string>` value immediately following `<key>...</key>` from an XML plist string.
pub fn extract_plist_string_from_xml(content: &str, key: &str) -> Option<String> {
    if let Ok(val) = plist::from_bytes::<plist::Value>(content.as_bytes()) {
        if let Some(dict) = val.as_dictionary() {
            return dict
                .get(key)
                .and_then(|v| v.as_string())
                .map(|s| s.trim().to_string());
        }
    }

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

/// Read an XML or binary macOS plist file as XML text without spawning external processes.
pub fn read_plist_as_xml(path: &Path) -> Option<String> {
    if let Ok(content) = std::fs::read_to_string(path) {
        if content.contains("<plist") {
            return Some(content);
        }
    }

    let val = plist::Value::from_file(path).ok()?;
    let mut buf = Vec::new();
    val.to_writer_xml(&mut buf).ok()?;
    String::from_utf8(buf).ok()
}
