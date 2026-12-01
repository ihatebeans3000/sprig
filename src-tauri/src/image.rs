//! Image files for the preview: the bytes of a file in the working tree, the index or a commit, base64-encoded, with a
//! MIME type from a fixed list of extensions. The page shows them only through <img> (never as markup, so an SVG's
//! scripts can't run). Files larger than MAX_BYTES come back without data.

use crate::git::runner::{git, run, Access, GitError, GitResult};
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::path::Path;

pub const MAX_BYTES: u64 = 20 * 1024 * 1024;

const TYPES: &[(&str, &str)] = &[
    ("png", "image/png"),
    ("jpg", "image/jpeg"),
    ("jpeg", "image/jpeg"),
    ("gif", "image/gif"),
    ("webp", "image/webp"),
    ("bmp", "image/bmp"),
    ("ico", "image/x-icon"),
    ("svg", "image/svg+xml"),
    ("avif", "image/avif"),
];

pub fn mime_of(path: &str) -> Option<&'static str> {
    let ext = Path::new(path).extension()?.to_str()?.to_ascii_lowercase();
    TYPES.iter().find(|(e, _)| *e == ext).map(|(_, m)| *m)
}

/// Which version of the file.
#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum At {
    Worktree,
    Index,
    Commit { rev: String },
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ImageData {
    pub mime: String,
    pub size: u64,
    /// Base64 of the bytes; None when the file is larger than MAX_BYTES.
    pub data: Option<String>,
}

pub fn read(repo: &Path, path: &str, at: &At) -> GitResult<ImageData> {
    read_up_to(repo, path, at, MAX_BYTES)
}

fn read_up_to(repo: &Path, path: &str, at: &At, limit: u64) -> GitResult<ImageData> {
    let mime = mime_of(path).ok_or_else(|| GitError::new("Sprig doesn't preview this kind of file."))?;
    let (size, bytes) = match at {
        At::Worktree => worktree(repo, path, limit)?,
        At::Index => blob(repo, &format!(":{path}"), limit)?,
        At::Commit { rev } => {
            if rev.is_empty() || rev.starts_with('-') || rev.contains(char::is_whitespace) {
                return Err(GitError::new("That revision name isn't valid."));
            }
            blob(repo, &format!("{rev}:{path}"), limit)?
        }
    };
    let data = bytes.map(|b| base64::engine::general_purpose::STANDARD.encode(b));
    Ok(ImageData { mime: mime.into(), size, data })
}

/// The working-tree file, through the same path guard as the file view; a symbolic link isn't followed.
fn worktree(repo: &Path, path: &str, limit: u64) -> GitResult<(u64, Option<Vec<u8>>)> {
    let full = crate::workfile::resolve(repo, path)?;
    let meta = std::fs::symlink_metadata(&full).map_err(|_| GitError::new("This file isn't in the working tree."))?;
    if meta.file_type().is_symlink() {
        return Err(GitError::new("This is a symbolic link."));
    }
    if meta.len() > limit {
        return Ok((meta.len(), None));
    }
    Ok((meta.len(), Some(std::fs::read(&full)?)))
}

/// A blob by spec (":path" for the index, "rev:path" for a commit), sized before it is read.
fn blob(repo: &Path, spec: &str, limit: u64) -> GitResult<(u64, Option<Vec<u8>>)> {
    let size_text = git(repo, &["cat-file", "-s", spec], Access::Read)?.text();
    let size: u64 = size_text.trim().parse().map_err(|_| GitError::new("Could not read that version of the file."))?;
    if size > limit {
        return Ok((size, None));
    }
    let out = run(repo, &["cat-file", "blob", spec], Access::Read, None, &[0])?;
    Ok((size, Some(out.stdout)))
}

#[cfg(test)]
mod tests {
    use super::{mime_of, read, read_up_to, At};
    use crate::git::runner::{git, Access};
    use base64::Engine;
    use std::fs;
    use std::path::Path;

    const NAME: &str = "caf\u{e9} \u{fc}.png";

    fn sh(d: &Path, args: &[&str]) {
        git(d, args, Access::Write).unwrap_or_else(|e| panic!("git {args:?}: {}", e.message));
    }

    fn bytes_at(d: &Path, at: &At) -> Vec<u8> {
        let data = read(d, NAME, at).unwrap().data.expect("data");
        base64::engine::general_purpose::STANDARD.decode(data).unwrap()
    }

    #[test]
    fn reads_the_working_tree_the_index_and_a_commit_apart() {
        let tmp = tempfile::TempDir::new().unwrap();
        let d = tmp.path();
        for a in [&["init", "-q", "-b", "main"][..], &["config", "user.name", "T"], &["config", "user.email", "t@example.com"]] {
            sh(d, a);
        }
        fs::write(d.join(NAME), b"v1").unwrap();
        sh(d, &["add", "-A"]);
        sh(d, &["commit", "-q", "-m", "one"]);
        fs::write(d.join(NAME), b"v2").unwrap();
        sh(d, &["add", "-A"]);
        fs::write(d.join(NAME), b"v3").unwrap();
        assert_eq!(bytes_at(d, &At::Commit { rev: "HEAD".into() }), b"v1");
        assert_eq!(bytes_at(d, &At::Index), b"v2");
        assert_eq!(bytes_at(d, &At::Worktree), b"v3");
        assert!(read(d, "gone.png", &At::Commit { rev: "HEAD".into() }).is_err(), "a missing side is an error, the page never asks for it");
        assert!(read(d, NAME, &At::Commit { rev: "--output=x".into() }).is_err());
        let big = read_up_to(d, NAME, &At::Worktree, 1).unwrap();
        assert_eq!((big.size, big.data), (2, None), "over the cap: the size, no data");
    }

    #[test]
    fn only_known_image_types() {
        assert_eq!(mime_of("a/Logo.SVG"), Some("image/svg+xml"));
        assert_eq!(mime_of("x.jpeg"), Some("image/jpeg"));
        assert_eq!(mime_of("notes.txt"), None);
        assert_eq!(mime_of("Makefile"), None);
    }
}
