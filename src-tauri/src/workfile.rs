//! Reading and saving for the file view and editor. Files in the working tree, or at a commit (bytes interpreted by the same rules).
//!
//! Rules:
//! - Paths are checked by real path (symlinks resolved) and must be inside the repository, not inside .git.
//! - Editable means a UTF-8 text file with a single line ending (LF or CRLF) that isn't a symlink.
//! - Text is handed over with line endings turned into \n (BOM stripped); saving restores the original line endings and BOM.
//!   So reading and saving without edits leaves the bytes unchanged.
//! - If the disk content differs from what was read just before saving (changed by a terminal or agent), it isn't overwritten.

use crate::git::{GitError, GitResult};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Component, Path, PathBuf};

/// Larger files aren't shown (opening in an editor is suggested).
pub const MAX_BYTES: u64 = 5 * 1024 * 1024;
/// Save refused: the disk content changed after reading.
pub const CHANGED_ON_DISK: i32 = 409;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FileContent {
    /// Text with line endings turned into \n. None if it can't be shown (reason says why).
    pub text: Option<String>,
    /// binary, too-large, not-utf8, link, submodule, missing.
    pub reason: Option<String>,
    pub size: u64,
    /// SHA-256 of the bytes read (checks the disk is unchanged when saving).
    pub hash: String,
    /// lf, crlf, mixed, none (no line breaks).
    pub line_ending: String,
    pub bom: bool,
    pub is_editable: bool,
    /// Symlink target, if a symlink.
    pub link_target: Option<String>,
}

pub fn hash_of(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

fn line_ending_of(text: &str) -> &'static str {
    let crlf = text.matches("\r\n").count();
    let lf = text.matches('\n').count() - crlf;
    let lone_cr = text.matches('\r').count() - crlf;
    match (crlf, lf, lone_cr) {
        (0, 0, 0) => "none",
        (0, _, 0) => "lf",
        (_, 0, 0) => "crlf",
        _ => "mixed",
    }
}

fn unreadable(reason: &str, size: u64, hash: String) -> FileContent {
    FileContent { text: None, reason: Some(reason.into()), size, hash, line_ending: "none".into(), bom: false, is_editable: false, link_target: None }
}

/// File too large to read (when only the size of a file at a commit is known).
pub fn too_large(size: u64) -> FileContent {
    unreadable("too-large", size, String::new())
}

/// Interprets bytes for viewing and editing. With can_edit false (at a commit), always read-only.
pub fn content_from_bytes(bytes: &[u8], can_edit: bool) -> FileContent {
    let (size, hash) = (bytes.len() as u64, hash_of(bytes));
    if size > MAX_BYTES {
        return unreadable("too-large", size, hash);
    }
    if bytes[..bytes.len().min(8000)].contains(&0) {
        return unreadable("binary", size, hash);
    }
    let Ok(raw) = std::str::from_utf8(bytes) else { return unreadable("not-utf8", size, hash) };
    let (bom, body) = raw.strip_prefix('\u{feff}').map_or((false, raw), |b| (true, b));
    let ending = line_ending_of(body);
    let text = if ending == "crlf" { body.replace("\r\n", "\n") } else { body.to_string() };
    let is_editable = can_edit && ending != "mixed";
    FileContent { text: Some(text), reason: None, size, hash, line_ending: ending.into(), bom, is_editable, link_target: None }
}

/// Repository-relative path to real path. Refuses absolute paths, .., inside .git, and outside the repository (including via symlinks).
pub fn resolve(repo: &Path, rel: &str) -> GitResult<PathBuf> {
    let outside = || GitError::new("That file is outside the repository.");
    let rel_path = Path::new(rel);
    let mut parts = rel_path.components();
    let is_plain = rel_path.components().all(|c| matches!(c, Component::Normal(_)));
    let first_is_git = parts.next().is_some_and(|c| c.as_os_str().eq_ignore_ascii_case(".git"));
    if rel.is_empty() || !is_plain || first_is_git {
        return Err(outside());
    }
    let root = fs::canonicalize(repo).map_err(|_| GitError::new("The repository folder is missing."))?;
    let joined = root.join(rel_path);
    let real_parent = joined.parent().and_then(|p| fs::canonicalize(p).ok()).ok_or_else(outside)?;
    let below = real_parent.strip_prefix(&root).map_err(|_| outside())?;
    if below.components().any(|c| c.as_os_str().eq_ignore_ascii_case(".git")) {
        return Err(outside());
    }
    Ok(real_parent.join(joined.file_name().ok_or_else(outside)?))
}

/// Reads a file in the working tree. A symlink only reports its target (not followed).
pub fn read(repo: &Path, rel: &str) -> GitResult<FileContent> {
    let path = resolve(repo, rel)?;
    let Ok(meta) = fs::symlink_metadata(&path) else { return Ok(unreadable("missing", 0, String::new())) };
    if meta.file_type().is_symlink() {
        let target = fs::read_link(&path).map(|t| t.to_string_lossy().into_owned()).ok();
        return Ok(FileContent { link_target: target, ..unreadable("link", 0, String::new()) });
    }
    if meta.is_dir() {
        return Ok(unreadable("submodule", 0, String::new()));
    }
    if meta.len() > MAX_BYTES {
        return Ok(unreadable("too-large", meta.len(), String::new()));
    }
    Ok(content_from_bytes(&fs::read(&path)?, true))
}

/// Edited text turned back into bytes with the original line endings and BOM.
pub fn to_bytes(text: &str, line_ending: &str, bom: bool) -> Vec<u8> {
    let body = if line_ending == "crlf" { text.replace("\r\n", "\n").replace('\n', "\r\n") } else { text.to_string() };
    let mut out = Vec::with_capacity(body.len() + 3);
    if bom {
        out.extend_from_slice("\u{feff}".as_bytes());
    }
    out.extend_from_slice(body.as_bytes());
    out
}

/// Writes to a temp file in the same folder, copies permissions, then swaps it in (so an interrupted write never leaves a half-written file).
fn replace_file(path: &Path, bytes: &[u8], permissions: fs::Permissions) -> GitResult<()> {
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let temp = path.with_file_name(format!(".{name}.sprig-{}.tmp", std::process::id()));
    let written = fs::write(&temp, bytes).and_then(|_| fs::set_permissions(&temp, permissions)).and_then(|_| fs::rename(&temp, path));
    if written.is_err() {
        let _ = fs::remove_file(&temp);
    }
    written.map_err(|e| GitError::new(format!("Could not save the file: {e}")))
}

/// Saves edited text. Refuses with CHANGED_ON_DISK if the disk differs from the hash at read time (expected_hash).
pub fn save(repo: &Path, rel: &str, text: &str, expected_hash: &str, line_ending: &str, bom: bool) -> GitResult<FileContent> {
    let path = resolve(repo, rel)?;
    let meta = fs::symlink_metadata(&path).map_err(|_| GitError::new("The file is gone. It may have been deleted or moved."))?;
    if !meta.is_file() {
        return Err(GitError::new("Only regular files can be edited here."));
    }
    if hash_of(&fs::read(&path)?) != expected_hash {
        return Err(GitError { message: "The file changed on disk after you opened it.".into(), code: Some(CHANGED_ON_DISK) });
    }
    if line_ending == "mixed" {
        return Err(GitError::new("This file mixes line endings, so it can only be viewed here."));
    }
    replace_file(&path, &to_bytes(text, line_ending, bom), meta.permissions())?;
    read(repo, rel)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git::files;
    use crate::git::runner::{git, Access};
    use tempfile::TempDir;

    fn isolate_env() {
        static ENV: std::sync::Once = std::sync::Once::new();
        ENV.call_once(|| unsafe {
            std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
            std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
        });
    }

    fn sh(dir: &Path, args: &[&str]) -> String {
        git(dir, args, Access::Write).unwrap_or_else(|e| panic!("git {args:?}: {}", e.message)).text()
    }

    /// Temp repository with files of various shapes committed.
    fn repo_with(files: &[(&str, &[u8])]) -> TempDir {
        isolate_env();
        let tmp = TempDir::new().unwrap();
        let dir = tmp.path();
        for args in [vec!["init", "-q", "-b", "main"], vec!["config", "user.name", "t"], vec!["config", "user.email", "t@e.x"], vec!["config", "commit.gpgsign", "false"], vec!["config", "core.autocrlf", "false"]] {
            sh(dir, &args);
        }
        for (rel, bytes) in files {
            let p = dir.join(rel);
            fs::create_dir_all(p.parent().unwrap()).unwrap();
            fs::write(&p, bytes).unwrap();
        }
        sh(dir, &["add", "-A"]);
        sh(dir, &["commit", "-q", "-m", "files"]);
        tmp
    }

    const SHAPES: &[(&str, &[u8])] = &[
        ("lf.txt", b"one\ntwo\n"), ("crlf.txt", b"one\r\ntwo\r\n"), ("noeol.txt", b"one\ntwo"),
        ("bom.txt", b"\xef\xbb\xbfone\n"), ("café/naïve.txt", "Zoë\n".as_bytes()), ("empty.txt", b""),
    ];

    #[test]
    fn saving_untouched_text_keeps_every_byte() {
        let shapes: Vec<(String, &[u8])> = SHAPES.iter().map(|(p, b)| (p.to_string(), *b)).collect();
        let names: Vec<(&str, &[u8])> = shapes.iter().map(|(p, b)| (p.as_str(), *b)).collect();
        let tmp = repo_with(&names);
        for (rel, _) in &names {
            let c = read(tmp.path(), rel).unwrap();
            assert!(c.is_editable, "{rel} should be editable");
            save(tmp.path(), rel, c.text.as_deref().unwrap(), &c.hash, &c.line_ending, c.bom).unwrap();
        }
        assert_eq!(sh(tmp.path(), &["status", "--porcelain"]), "", "nothing changed after saving untouched text");
    }

    #[cfg(unix)]
    #[test]
    fn saving_keeps_the_executable_bit() {
        use std::os::unix::fs::PermissionsExt;
        let tmp = repo_with(&[("run.sh", b"#!/bin/sh\necho hi\n")]);
        let p = tmp.path().join("run.sh");
        fs::set_permissions(&p, fs::Permissions::from_mode(0o755)).unwrap();
        sh(tmp.path(), &["add", "run.sh"]);
        sh(tmp.path(), &["commit", "-q", "-m", "exec"]);
        let c = read(tmp.path(), "run.sh").unwrap();
        save(tmp.path(), "run.sh", "#!/bin/sh\necho bye\n", &c.hash, &c.line_ending, c.bom).unwrap();
        assert_eq!(fs::metadata(&p).unwrap().permissions().mode() & 0o777, 0o755);
    }

    #[test]
    fn edits_go_back_with_the_original_line_endings() {
        let tmp = repo_with(&[("crlf.txt", b"one\r\ntwo\r\n"), ("bom.txt", b"\xef\xbb\xbfone\n")]);
        let c = read(tmp.path(), "crlf.txt").unwrap();
        assert_eq!((c.text.as_deref(), c.line_ending.as_str()), (Some("one\ntwo\n"), "crlf"));
        save(tmp.path(), "crlf.txt", "one\nthree\n", &c.hash, &c.line_ending, c.bom).unwrap();
        assert_eq!(fs::read(tmp.path().join("crlf.txt")).unwrap(), b"one\r\nthree\r\n");
        let b = read(tmp.path(), "bom.txt").unwrap();
        save(tmp.path(), "bom.txt", "two\n", &b.hash, &b.line_ending, b.bom).unwrap();
        assert_eq!(fs::read(tmp.path().join("bom.txt")).unwrap(), b"\xef\xbb\xbftwo\n");
    }

    #[test]
    fn a_file_changed_on_disk_is_not_overwritten() {
        let tmp = repo_with(&[("a.txt", b"mine\n")]);
        let c = read(tmp.path(), "a.txt").unwrap();
        fs::write(tmp.path().join("a.txt"), b"theirs\n").unwrap();
        let err = save(tmp.path(), "a.txt", "mine edited\n", &c.hash, &c.line_ending, c.bom).unwrap_err();
        assert_eq!(err.code, Some(CHANGED_ON_DISK));
        assert_eq!(fs::read(tmp.path().join("a.txt")).unwrap(), b"theirs\n");
    }

    #[test]
    fn mixed_endings_binary_and_large_are_view_only() {
        let big = vec![b'a'; (MAX_BYTES + 1) as usize];
        let tmp = repo_with(&[("mixed.txt", b"a\r\nb\n"), ("bin.dat", b"\x00\x01\x02"), ("latin1.txt", b"caf\xe9\n")]);
        let mixed = read(tmp.path(), "mixed.txt").unwrap();
        assert!(mixed.text.is_some() && !mixed.is_editable);
        assert!(save(tmp.path(), "mixed.txt", "a\n", &mixed.hash, &mixed.line_ending, false).is_err());
        assert_eq!(read(tmp.path(), "bin.dat").unwrap().reason.as_deref(), Some("binary"));
        assert_eq!(read(tmp.path(), "latin1.txt").unwrap().reason.as_deref(), Some("not-utf8"));
        assert_eq!(content_from_bytes(&big, true).reason.as_deref(), Some("too-large"));
    }

    #[test]
    fn paths_outside_the_repository_are_refused() {
        let tmp = repo_with(&[("a.txt", b"x\n")]);
        for bad in ["../a.txt", ".git/config", "/etc/hosts", "", "a/../../x"] {
            assert!(resolve(tmp.path(), bad).is_err(), "{bad} must be refused");
        }
        assert!(save(tmp.path(), ".git/HEAD", "x", "", "lf", false).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn symlinks_are_not_followed_out_or_written() {
        let outside = TempDir::new().unwrap();
        fs::write(outside.path().join("secret.txt"), b"s\n").unwrap();
        let tmp = repo_with(&[("a.txt", b"x\n")]);
        std::os::unix::fs::symlink(outside.path(), tmp.path().join("out")).unwrap();
        std::os::unix::fs::symlink("a.txt", tmp.path().join("link.txt")).unwrap();
        assert!(resolve(tmp.path(), "out/secret.txt").is_err(), "a folder link leading outside is refused");
        let link = read(tmp.path(), "link.txt").unwrap();
        assert_eq!((link.reason.as_deref(), link.link_target.as_deref()), (Some("link"), Some("a.txt")));
        assert!(save(tmp.path(), "link.txt", "y\n", &link.hash, "lf", false).is_err());
    }

    #[test]
    fn finds_text_in_tracked_new_and_committed_files() {
        let tmp = repo_with(&[("src/a.txt", b"Alpha queue\nbeta\n"), ("bin.dat", b"queue\x00\x01")]);
        let head = sh(tmp.path(), &["rev-parse", "HEAD"]).trim().to_string();
        fs::write(tmp.path().join("new.txt"), b"QUEUE later\n").unwrap();
        let any = files::GrepOptions::default();
        let paths = |opts: &files::GrepOptions, q: &str, rev: Option<&str>| -> Vec<String> { files::grep(tmp.path(), q, rev, opts, 50).unwrap().into_iter().map(|h| h.path).collect() };
        assert_eq!(paths(&any, "queue", None), vec!["new.txt", "src/a.txt"], "case-insensitive, untracked included, binary skipped");
        assert_eq!(paths(&any, "queue", Some(&head)), vec!["src/a.txt"]);
        assert!(paths(&any, "q", None).is_empty(), "one letter is too short to search");
        let case = files::GrepOptions { case_sensitive: true, ..Default::default() };
        assert_eq!(paths(&case, "QUEUE", None), vec!["new.txt"]);
        let word = files::GrepOptions { whole_word: true, ..Default::default() };
        assert!(paths(&word, "queu", None).is_empty(), "whole word does not match part of a word");
        let regex = files::GrepOptions { regex: true, ..Default::default() };
        assert_eq!(paths(&regex, "^alpha q", None), vec!["src/a.txt"]);
        let one = files::GrepOptions { path: Some("src/a.txt".into()), ..Default::default() };
        assert_eq!(paths(&one, "queue", None), vec!["src/a.txt"], "only inside the given file");
        let bad = files::GrepOptions { regex: true, ..Default::default() };
        assert!(files::grep(tmp.path(), "(unclosed", None, &bad, 50).is_err(), "a broken pattern is an error, not a crash");
    }

    #[test]
    fn lists_tracked_new_and_committed_files() {
        let tmp = repo_with(&[("src/a.txt", b"a\n"), ("b.txt", b"b\n")]);
        let head = sh(tmp.path(), &["rev-parse", "HEAD"]).trim().to_string();
        fs::write(tmp.path().join("new.txt"), b"n\n").unwrap();
        fs::write(tmp.path().join(".gitignore"), b"ignored.txt\n").unwrap();
        fs::write(tmp.path().join("ignored.txt"), b"i\n").unwrap();
        let now: Vec<(String, bool)> = files::list(tmp.path(), None, 100).unwrap().into_iter().map(|f| (f.path, f.is_untracked)).collect();
        assert_eq!(now, vec![(".gitignore".into(), true), ("b.txt".into(), false), ("new.txt".into(), true), ("src/a.txt".into(), false)]);
        let then: Vec<String> = files::list(tmp.path(), Some(&head), 100).unwrap().into_iter().map(|f| f.path).collect();
        assert_eq!(then, vec!["b.txt", "src/a.txt"]);
        let (size, bytes) = files::blob(tmp.path(), &head, "src/a.txt").unwrap();
        assert_eq!((size, bytes.as_deref()), (2, Some(&b"a\n"[..])));
        assert!(!content_from_bytes(&bytes.unwrap(), false).is_editable, "files at a commit are view-only");
    }
}
