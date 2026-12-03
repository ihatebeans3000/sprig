//! Submodules: repositories inside this one. This repository records only where each comes from (.gitmodules) and which
//! commit to check out there. Lists them with their state, initializes and updates them, adds and removes them.

use super::runner::{git, Access, GitError, GitResult};
use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Submodule {
    pub name: String,
    pub path: String,
    pub url: String,
    /// The commit this repository records for it.
    pub recorded: String,
    /// What is checked out there; None when it isn't initialized (an empty folder).
    pub current: Option<String>,
    /// ok, moved (a different commit than the recorded one is checked out), uninitialized, conflict.
    pub state: String,
    /// Uncommitted changes (or new files) inside it.
    pub has_changes: bool,
}

/// name → (path, url) from .gitmodules ("submodule.<name>.path <value>").
fn declared(repo: &Path) -> HashMap<String, (String, String)> {
    let Ok(out) = git(repo, &["config", "-f", ".gitmodules", "--get-regexp", r"^submodule\..*\.(path|url)$"], Access::Read) else {
        return HashMap::new();
    };
    let mut found: HashMap<String, (String, String)> = HashMap::new();
    for line in out.text().lines() {
        let Some((key, value)) = line.split_once(' ') else { continue };
        let key = key.trim_start_matches("submodule.");
        if let Some(name) = key.strip_suffix(".path") {
            found.entry(name.to_string()).or_default().0 = value.to_string();
        } else if let Some(name) = key.strip_suffix(".url") {
            found.entry(name.to_string()).or_default().1 = value.to_string();
        }
    }
    found
}

/// path → recorded commit, from the index (mode 160000 entries).
fn recorded(repo: &Path) -> HashMap<String, String> {
    let Ok(out) = git(repo, &["ls-files", "-s", "-z"], Access::Read) else { return HashMap::new() };
    out.text().split('\0').filter_map(|e| {
        let (meta, path) = e.split_once('\t')?;
        let mut f = meta.split(' ');
        (f.next()? == "160000").then(|| (path.to_string(), f.next().unwrap_or("").to_string()))
    }).collect()
}

/// path → (flag, commit) from `git submodule status`: ' ' recorded commit checked out, '+' another one, '-' not
/// initialized, 'U' conflict. The commit is the checked-out one for '+'.
fn flags(repo: &Path) -> HashMap<String, (char, String)> {
    let Ok(out) = git(repo, &["submodule", "status"], Access::Read) else { return HashMap::new() };
    out.text().lines().filter_map(|l| {
        let flag = l.chars().next()?;
        let (oid, rest) = l.get(1..)?.split_once(' ')?;
        // " (describe)" follows the path when the submodule is checked out.
        let path = match rest.rfind(" (") { Some(i) if rest.ends_with(')') => &rest[..i], _ => rest };
        Some((path.to_string(), (flag, oid.to_string())))
    }).collect()
}

/// Of these submodule paths, those with uncommitted changes or new files inside (porcelain v2: sub field S<c><m><u>).
/// Limited to the submodules so the rest of the working tree isn't scanned again.
fn with_changes(repo: &Path, paths: &[String]) -> Vec<String> {
    let mut args = vec!["status", "--porcelain=v2", "-z", "--ignore-submodules=none", "--"];
    args.extend(paths.iter().map(String::as_str));
    let Ok(out) = git(repo, &args, Access::Read) else { return Vec::new() };
    out.text().split('\0').filter_map(|e| {
        let f: Vec<&str> = e.splitn(9, ' ').collect();
        let sub = f.get(2)?;
        (f.first() == Some(&"1") && sub.starts_with('S') && (sub.as_bytes().get(2) == Some(&b'M') || sub.as_bytes().get(3) == Some(&b'U')))
            .then(|| f.get(8).map(|p| p.to_string()))?
    }).collect()
}

/// Runs on every reload: a repository without .gitmodules costs one file check.
pub fn list(repo: &Path) -> GitResult<Vec<Submodule>> {
    if !repo.join(".gitmodules").is_file() {
        return Ok(Vec::new());
    }
    let declared = declared(repo);
    let paths: Vec<String> = declared.values().map(|(p, _)| p.clone()).filter(|p| !p.is_empty()).collect();
    if paths.is_empty() {
        return Ok(Vec::new());
    }
    let (rec, flag, changed) = (recorded(repo), flags(repo), with_changes(repo, &paths));
    let mut all: Vec<Submodule> = declared.into_iter().map(|(name, (path, url))| {
        let (f, oid) = flag.get(&path).cloned().unwrap_or(('-', String::new()));
        let state = match f { '+' => "moved", '-' => "uninitialized", 'U' => "conflict", _ => "ok" };
        let has_changes = changed.contains(&path);
        Submodule { recorded: rec.get(&path).cloned().unwrap_or_default(), current: (f != '-').then_some(oid), state: state.into(), has_changes, name, path, url }
    }).collect();
    all.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(all)
}

fn check_path(path: &str) -> GitResult<()> {
    if path.trim().is_empty() || path.starts_with('-') || path.split(['/', '\\']).any(|p| p == "..") {
        return Err(GitError::new(format!("Not a usable folder: {path}")));
    }
    Ok(())
}

/// Clones what's missing and checks out the recorded commits (git submodule update --init --recursive). One, or all.
pub fn update(repo: &Path, path: Option<&str>) -> GitResult<()> {
    let mut args = vec!["submodule", "update", "--init", "--recursive"];
    if let Some(p) = path {
        check_path(p)?;
        args.extend(["--", p]);
    }
    git(repo, &args, Access::Write).map(|_| ())
}

/// Adds a submodule (cloned into path) and stages it with .gitmodules; committing records it.
pub fn add(repo: &Path, url: &str, path: &str) -> GitResult<()> {
    if url.trim().is_empty() || url.trim().starts_with('-') {
        return Err(GitError::new("Enter the repository address."));
    }
    check_path(path)?;
    git(repo, &["submodule", "add", "--", url.trim(), path.trim()], Access::Write).map(|_| ())
}

/// Files with uncommitted changes inside a checked-out submodule (new files too, not ignored ones), as paths from the
/// outer repository ("libs/lib/a.txt"). Empty when it isn't checked out: git would answer for the outer repository.
pub fn changed_files(repo: &Path, path: &str) -> GitResult<Vec<String>> {
    check_path(path)?;
    let dir = repo.join(path);
    if !dir.join(".git").exists() {
        return Ok(Vec::new());
    }
    let args = ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames", "--ignore-submodules=all"];
    let out = git(&dir, &args, Access::Read)?.text();
    let prefix = path.trim_end_matches(['/', '\\']);
    Ok(out.split('\0').filter_map(|e| e.get(3..)).filter(|p| !p.is_empty()).map(|p| format!("{prefix}/{p}")).collect())
}

/// Removes a submodule: its files and its .gitmodules entry, staged; committing records it. Its clone under .git/modules
/// stays, so adding it again doesn't download it again.
pub fn remove(repo: &Path, path: &str) -> GitResult<()> {
    check_path(path)?;
    git(repo, &["submodule", "deinit", "-f", "--", path], Access::Write)?;
    git(repo, &["rm", "-f", "-q", "--", path], Access::Write).map(|_| ())
}
