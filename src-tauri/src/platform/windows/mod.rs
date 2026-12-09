pub mod apps;
pub mod capabilities;
pub mod dev_junk;
pub mod optimizer;
pub mod privacy;
pub mod repair;
pub mod safety;
pub mod startup;
pub mod system_info;
pub mod system_junk;

use serde_json::Value;

/// Parse a PowerShell `ConvertTo-Json` response that may be either an array or a single object.
pub fn parse_json_array(raw: &str) -> Vec<Value> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }
    match serde_json::from_str::<Value>(trimmed) {
        Ok(Value::Array(arr)) => arr,
        Ok(obj @ Value::Object(_)) => vec![obj],
        _ => Vec::new(),
    }
}
