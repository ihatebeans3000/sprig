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
    checkout_with(repo, name, remote, false)
}

/// discard: throws away uncommitted changes that are in the way (git switch --discard-changes).
pub fn checkout_with(repo: &Path, name: &str, remote: bool, discard: bool) -> GitResult<()> {
    check_name(repo, name)?;
    let local = name.split_once('/').map(|(_, b)| b).unwrap_or(name);
    let has_local = remote && git(repo, &["rev-parse", "--verify", "--quiet", &format!("refs/heads/{local}")], Access::Read).is_ok();
    let mut args = vec!["switch"];
    if discard {
        args.push("--discard-changes");
    }
    match (remote, has_local) {
        (true, true) => args.push(local),
        (true, false) => args.extend(["--track", name]),
        (false, _) => args.push(name),
    }
    git(repo, &args, Access::Write).map(|_| ())
}

/// Checks out a commit hash (detached HEAD).
pub fn checkout_commit(repo: &Path, oid: &str) -> GitResult<()> {
    checkout_commit_with(repo, oid, false)
}

pub fn checkout_commit_with(repo: &Path, oid: &str, discard: bool) -> GitResult<()> {
    if !oid.chars().all(|c| c.is_ascii_hexdigit()) || oid.len() < 4 {
        return Err(GitError::new(format!("Not a commit id: {oid}")));
    }
    let args: &[&str] = if discard { &["switch", "--discard-changes", "--detach", oid] } else { &["switch", "--detach", oid] };
    git(repo, args, Access::Write).map(|_| ())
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
/// mode: default (fast-forward when possible), no-ff (always a merge commit), ff-only, squash (changes staged, no commit),
/// no-commit (stops before the merge commit, still mid-merge).
pub fn merge(repo: &Path, name: &str, mode: &str) -> GitResult<()> {
    if name.starts_with('-') {
        return Err(GitError::new(format!("Not a valid name: {name}")));
    }
    let flags: &[&str] = match mode {
        "default" => &["--no-edit"],
        "no-ff" => &["--no-ff", "--no-edit"],
        "ff-only" => &["--ff-only"],
        "squash" => &["--squash"],
        "no-commit" => &["--no-commit", "--no-ff"],
        _ => return Err(GitError::new(format!("Unknown merge mode: {mode}"))),
    };
    let mut args = vec!["merge"];
    args.extend_from_slice(flags);
    args.extend(["--end-of-options", name]);
    git(repo, &args, Access::Write).map(|_| ())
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
