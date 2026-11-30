//! Copies of working-tree files taken right before Sprig overwrites or deletes them (discard, hunk and line discard,
//! Ours/Theirs, and restoring a backup), so the change can be undone. Copies live outside the repository, in the app's
//! data folder: one folder per backup holding the files and a manifest. Old backups are pruned.

use crate::git::{GitError, GitResult};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Files larger than this are not copied (the backup lists them as not kept).
const MAX_FILE_BYTES: u64 = 100 * 1024 * 1024;
const KEEP_COUNT: usize = 100;
const KEEP_SECS: u64 = 30 * 24 * 3600;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BackupFile {
    pub path: String,
    /// false: the file didn't exist then, so restoring removes it.
    pub existed: bool,
    /// true: not copied (too large, a folder or a link).
    pub skipped: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Backup {
    pub id: String,
    /// Seconds since 1970.
    pub time: u64,
    /// What was about to happen, e.g. "Discard changes".
    pub reason: String,
    pub files: Vec<BackupFile>,
}

fn now() -> (u64, u32) {
    let d = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    (d.as_secs(), d.subsec_nanos())
}

/// One folder per repository, named by a hash of its path.
fn repo_dir(base: &Path, repo: &Path) -> PathBuf {
    let digest = Sha256::digest(repo.to_string_lossy().as_bytes());
    let name: String = digest.iter().take(8).map(|b| format!("{b:02x}")).collect();
    base.join("discarded").join(name)
}

/// A relative path that stays inside the repository (no absolute path, no "..").
fn inside(repo: &Path, rel: &str) -> GitResult<PathBuf> {
    let p = Path::new(rel);
    if rel.is_empty() || !p.components().all(|c| matches!(c, Component::Normal(_))) {
        return Err(GitError::new(format!("Refused a path outside the repository: {rel}")));
    }
    Ok(repo.join(p))
}

fn io(what: &str, e: std::io::Error) -> GitError {
    GitError::new(format!("Couldn't keep a backup ({what}): {e}"))
}

/// Copies one file into the backup folder as files/<index>. Returns its manifest entry.
fn keep_file(repo: &Path, rel: &str, store: &Path) -> GitResult<BackupFile> {
    let src = inside(repo, rel)?;
    let entry = |existed, skipped| BackupFile { path: rel.to_string(), existed, skipped };
    match fs::symlink_metadata(&src) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(entry(false, false)),
        Err(e) => Err(io(rel, e)),
        Ok(m) if !m.is_file() || m.len() > MAX_FILE_BYTES => Ok(entry(true, true)),
        Ok(_) => fs::copy(&src, store).map(|_| entry(true, false)).map_err(|e| io(rel, e)),
    }
}

/// Keeps a copy of these paths as they are now. Fails (and the caller must not go on) if a copy can't be made.
pub fn save(base: &Path, repo: &Path, paths: &[String], reason: &str) -> GitResult<Backup> {
    let (time, nanos) = now();
    let id = format!("{time}-{nanos:09}");
    let dir = repo_dir(base, repo).join(&id);
    fs::create_dir_all(dir.join("files")).map_err(|e| io("folder", e))?;
    let files = paths.iter().enumerate()
        .map(|(i, rel)| keep_file(repo, rel, &dir.join("files").join(i.to_string())))
        .collect::<GitResult<Vec<_>>>()?;
    let backup = Backup { id, time, reason: reason.to_string(), files };
    let json = serde_json::to_vec_pretty(&backup).map_err(|e| GitError::new(e.to_string()))?;
    fs::write(dir.join("manifest.json"), json).map_err(|e| io("manifest", e))?;
    prune(&repo_dir(base, repo));
    Ok(backup)
}

fn read(dir: &Path) -> Option<Backup> {
    serde_json::from_slice(&fs::read(dir.join("manifest.json")).ok()?).ok()
}

/// This repository's backups, newest first.
pub fn list(base: &Path, repo: &Path) -> Vec<Backup> {
    let Ok(entries) = fs::read_dir(repo_dir(base, repo)) else { return Vec::new() };
    let mut all: Vec<Backup> = entries.flatten().filter_map(|e| read(&e.path())).collect();
    all.sort_by(|a, b| b.id.cmp(&a.id));
    all
}

/// Keeps the newest KEEP_COUNT backups younger than KEEP_SECS.
fn prune(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    let mut ids: Vec<String> = entries.flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    ids.sort_by(|a, b| b.cmp(a));
    let oldest = now().0.saturating_sub(KEEP_SECS);
    for (i, id) in ids.iter().enumerate() {
        let time: u64 = id.split('-').next().and_then(|t| t.parse().ok()).unwrap_or(0);
        if i >= KEEP_COUNT || time < oldest {
            let _ = fs::remove_dir_all(dir.join(id));
        }
    }
}

/// Puts the backed-up files back. First keeps a copy of their current state, so the restore can be undone too.
/// Returns that new backup.
pub fn restore(base: &Path, repo: &Path, id: &str) -> GitResult<Backup> {
    if id.contains(['/', '\\']) || id.contains("..") {
        return Err(GitError::new("Unknown backup."));
    }
    let dir = repo_dir(base, repo).join(id);
    let backup = read(&dir).ok_or_else(|| GitError::new("That backup is gone."))?;
    let kept: Vec<(usize, &BackupFile)> = backup.files.iter().enumerate().filter(|(_, f)| !f.skipped).collect();
    let paths: Vec<String> = kept.iter().map(|(_, f)| f.path.clone()).collect();
    let safety = save(base, repo, &paths, "Before restoring")?;
    for (i, f) in kept {
        let dst = inside(repo, &f.path)?;
        if f.existed {
            if let Some(parent) = dst.parent() { fs::create_dir_all(parent).map_err(|e| io(&f.path, e))?; }
            fs::copy(dir.join("files").join(i.to_string()), &dst).map_err(|e| io(&f.path, e))?;
        } else if dst.exists() {
            fs::remove_file(&dst).map_err(|e| io(&f.path, e))?;
        }
    }
    Ok(safety)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn keeps_and_restores_files_including_ones_that_did_not_exist() {
        let (base, repo) = (TempDir::new().unwrap(), TempDir::new().unwrap());
        let r = repo.path();
        fs::create_dir_all(r.join("café dir")).unwrap();
        fs::write(r.join("café dir/a.txt"), b"one\r\ntwo\r\n").unwrap();
        let b = save(base.path(), r, &["café dir/a.txt".into(), "new.txt".into()], "Discard changes").unwrap();
        assert_eq!(b.files.iter().map(|f| f.existed).collect::<Vec<_>>(), vec![true, false]);
        fs::write(r.join("café dir/a.txt"), b"changed").unwrap();
        fs::write(r.join("new.txt"), b"appeared").unwrap();
        let safety = restore(base.path(), r, &b.id).unwrap();
        assert_eq!(fs::read(r.join("café dir/a.txt")).unwrap(), b"one\r\ntwo\r\n");
        assert!(!r.join("new.txt").exists(), "a file that didn't exist is removed again");
        assert_eq!(safety.reason, "Before restoring");
        restore(base.path(), r, &safety.id).unwrap();
        assert_eq!(fs::read(r.join("café dir/a.txt")).unwrap(), b"changed", "the restore itself can be undone");
        assert_eq!(list(base.path(), r).len(), 3);
    }

    #[test]
    fn refuses_paths_outside_the_repository() {
        let (base, repo) = (TempDir::new().unwrap(), TempDir::new().unwrap());
        assert!(save(base.path(), repo.path(), &["../secret".into()], "x").is_err());
        assert!(save(base.path(), repo.path(), &["/etc/passwd".into()], "x").is_err());
        assert!(restore(base.path(), repo.path(), "../x").is_err());
    }
}
