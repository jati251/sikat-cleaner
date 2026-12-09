use std::ffi::OsStr;
use std::process::Command;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

/// Create a `std::process::Command` that never flashes a console window on Windows.
pub fn silent_command<S: AsRef<OsStr>>(program: S) -> Command {
    #[cfg_attr(not(target_os = "windows"), allow(unused_mut))]
    let mut cmd = Command::new(program);
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// Safely single-quote an argument for POSIX shells, escaping embedded single quotes.
pub fn shell_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "'\\''"))
}

/// Safely single-quote an argument for PowerShell, escaping embedded single quotes.
pub fn ps_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

/// Capitalize the first character of each whitespace-delimited word.
pub fn capitalize_words(s: &str) -> String {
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_shell_quote_escapes_special_chars() {
        assert_eq!(shell_quote("/tmp/simple"), "'/tmp/simple'");
        assert_eq!(
            shell_quote("/tmp/it's a $(test)"),
            "'/tmp/it'\\''s a $(test)'"
        );
    }

    #[test]
    fn test_ps_quote_escapes_single_quotes() {
        assert_eq!(ps_quote("C:\\Users\\O'Brien"), "'C:\\Users\\O''Brien'");
    }

    #[test]
    fn test_capitalize_words() {
        assert_eq!(capitalize_words("google keystone agent"), "Google Keystone Agent");
    }
}
