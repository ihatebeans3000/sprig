//! Branch and tag operations: checkout, create, delete, rename, merge, tag.

use super::runner::{git, Access, GitError, GitResult};
use serde::Serialize;
use std::path::Path;

/// Rejects names that look like options or break git's rules.
pub fn check_name(repo: &Path, name: &str) -> GitResult<()> {
    if name.trim().is_empty() || name.starts_with('-') {
        return Err(GitError::new(format!("Not a valid name: {name}")));
    }
    git(repo, &["check-ref-format", "--branch", name], Access::Read)
        .map(|_| ())
        .map_err(|_| GitError::new(format!("Not a valid name: {name}")))
}

/// Checks out a local branch. For a remote branch (origin/x), creates a tracking branch with the same name and checks it out.
pub fn checkout(repo: &Path, name: &str, remote: bool) -> GitResult<()> {
    check_name(repo, name)?;
    if remote {
        let local = name.split_once('/').map(|(_, b)| b).unwrap_or(name);
        let exists = git(repo, &["rev-parse", "--verify", "--quiet", &format!("refs/heads/{local}")], Access::Read).is_ok();
        if exists {
            git(repo, &["switch", local], Access::Write)?;
        } else {
            git(repo, &["switch", "--track", name], Access::Write)?;
        }
    } else {
        git(repo, &["switch", name], Access::Write)?;
    }
    Ok(())
}

/// Checks out a commit hash (detached HEAD).
pub fn checkout_commit(repo: &Path, oid: &str) -> GitResult<()> {
    if !oid.chars().all(|c| c.is_ascii_hexdigit()) || oid.len() < 4 {
        return Err(GitError::new(format!("Not a commit id: {oid}")));
    }
    git(repo, &["switch", "--detach", oid], Access::Write).map(|_| ())
}

pub fn create(repo: &Path, name: &str, start: Option<&str>, switch_to: bool) -> GitResult<()> {
    check_name(repo, name)?;
    let start = start.filter(|s| !s.is_empty()).unwrap_or("HEAD");
    if switch_to {
        git(repo, &["switch", "-c", name, start], Access::Write)?;
    } else {
        git(repo, &["branch", name, start], Access::Write)?;
    }
    Ok(())
}

/// Without force, unmerged branches aren't deleted (-d).
pub fn delete(repo: &Path, name: &str, force: bool) -> GitResult<()> {
    check_name(repo, name)?;
    git(repo, &["branch", if force { "-D" } else { "-d" }, name], Access::Write).map(|_| ())
}

pub fn rename(repo: &Path, from: &str, to: &str) -> GitResult<()> {
    check_name(repo, from)?;
    check_name(repo, to)?;
    git(repo, &["branch", "-m", from, to], Access::Write).map(|_| ())
}

/// Merges the given branch into the current one. On conflict, returns an error and the repository stays mid-merge.
pub fn merge(repo: &Path, name: &str) -> GitResult<()> {
    if name.starts_with('-') {
        return Err(GitError::new(format!("Not a valid name: {name}")));
    }
    git(repo, &["merge", "--no-edit", name], Access::Write).map(|_| ())
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub name: String,
    pub oid: String,
}

pub fn tags(repo: &Path) -> GitResult<Vec<Tag>> {
    let out = git(
        repo,
        &["for-each-ref", "--sort=-creatordate", "--format=%(refname:short)%00%(*objectname)%00%(objectname)", "refs/tags"],
        Access::Read,
    )?;
    Ok(out
        .text()
        .lines()
        .filter_map(|l| {
            let f: Vec<&str> = l.split('\0').collect();
            // Annotated tags use *objectname (the commit they point to).
            let oid = if f.get(1).is_some_and(|s| !s.is_empty()) { f[1] } else { f.get(2)? };
            Some(Tag { name: f.first()?.to_string(), oid: oid.to_string() })
        })
        .collect())
}

pub fn check_tag_name(repo: &Path, name: &str) -> GitResult<()> {
    if name.trim().is_empty() || name.starts_with('-') {
        return Err(GitError::new(format!("Not a valid tag name: {name}")));
    }
    git(repo, &["check-ref-format", &format!("refs/tags/{name}")], Access::Read)
        .map(|_| ())
        .map_err(|_| GitError::new(format!("Not a valid tag name: {name}")))
}

pub fn create_tag(repo: &Path, name: &str, oid: &str, message: Option<&str>) -> GitResult<()> {
    if oid.starts_with('-') {
        return Err(GitError::new(format!("Not a valid commit: {oid}")));
    }
    check_tag_name(repo, name)?;
    match message.filter(|m| !m.trim().is_empty()) {
        Some(m) => git(repo, &["tag", "-a", name, "-m", m, oid], Access::Write)?,
        None => git(repo, &["tag", name, oid], Access::Write)?,
    };
    Ok(())
}

pub fn delete_tag(repo: &Path, name: &str) -> GitResult<()> {
    if name.starts_with('-') {
        return Err(GitError::new(format!("Not a valid tag name: {name}")));
    }
    git(repo, &["tag", "-d", name], Access::Write).map(|_| ())
}
