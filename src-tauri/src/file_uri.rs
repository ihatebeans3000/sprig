//! file: URIs (as Dart's package_config.json writes them) to paths. Percent escapes are decoded (spaces and
//! non-ASCII folder names), and on Windows `file:///C:/x` is `C:/x`, not `/C:/x`.

use std::path::{Path, PathBuf};

fn hex(c: u8) -> Option<u8> {
    (c as char).to_digit(16).map(|d| d as u8)
}

/// %XX escapes as bytes, read as UTF-8.
fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if let (b'%', Some(Some(h)), Some(Some(l))) = (b[i], b.get(i + 1).map(|&c| hex(c)), b.get(i + 2).map(|&c| hex(c))) {
            out.push(h * 16 + l);
            i += 3;
            continue;
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// On Windows a drive in a file URI path keeps a leading slash ("/C:/x"); drop it.
fn drive_path(path: &str) -> &str {
    let b = path.as_bytes();
    let is_drive = b.len() >= 3 && b[0] == b'/' && b[1].is_ascii_alphabetic() && b[2] == b':';
    if cfg!(windows) && is_drive { &path[1..] } else { path }
}

/// A file: URI, or a path relative to base. Other schemes give None.
pub fn uri_to_path(uri: &str, base: &Path) -> Option<PathBuf> {
    match uri.strip_prefix("file://") {
        Some(rest) => {
            let path = percent_decode(rest.strip_prefix("localhost").unwrap_or(rest));
            Some(PathBuf::from(drive_path(&path)))
        }
        None if !uri.contains("://") => Some(base.join(percent_decode(uri))),
        None => None,
    }
}

#[cfg(test)]
mod tests {
    use super::uri_to_path;
    use std::path::{Path, PathBuf};

    #[test]
    fn decodes_escapes_and_relative_paths() {
        let base = Path::new("/w/app/.dart_tool");
        assert_eq!(uri_to_path("file:///Users/a%20b/caf%C3%A9/dio", base), Some(PathBuf::from("/Users/a b/café/dio")));
        assert_eq!(uri_to_path("../lib%20x/", base), Some(base.join("../lib x/")));
        assert_eq!(uri_to_path("https://example.com/x", base), None);
    }

    #[cfg(windows)]
    #[test]
    fn windows_drive_uris_become_drive_paths() {
        let p = uri_to_path("file:///C:/Users/me/AppData/Local/Pub/Cache/hosted/pub.dev/dio-5.4.0", Path::new("C:/w")).unwrap();
        assert_eq!(p, PathBuf::from(r"C:\Users\me\AppData\Local\Pub\Cache\hosted\pub.dev\dio-5.4.0"));
    }
}
