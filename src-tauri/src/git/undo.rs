//! Undoing recent work: the last commit (back to the HEAD seen right before it, so an amend is undone too) and the
//! current branch's own reflog (where the branch pointed before commits, resets, rebases and merges).

use super::runner::{git, Access, GitError, GitResult};
use super::worktree::operation;
use serde::Serialize;
use std::path::Path;

fn head(repo: &Path) -> Option<String> {
    git(repo, &["rev-parse", "--verify", "-q", "HEAD"], Access::Read).ok().map(|o| o.text().trim().to_string()).filter(|s| !s.is_empty())
}

fn branch(repo: &Path) -> GitResult<String> {
    let out = git(repo, &["symbolic-ref", "-q", "--short", "HEAD"], Access::Read)
        .map_err(|_| GitError::new("No branch is checked out (detached HEAD)."))?;
    Ok(out.text().trim().to_string())
}

/// Whether a remote-tracking branch already contains this commit (undoing it would need a force push).
pub fn is_pushed(repo: &Path, oid: &str) -> GitResult<bool> {
    let out = git(repo, &["branch", "-r", "--contains", oid], Access::Read)?;
    Ok(!out.text().trim().is_empty())
}

/// Undoes the commit `made` by moving the branch back to `before` (None: it was the first commit). Its changes stay
/// staged. Refuses if HEAD has moved on since, or while a merge or rebase is in progress.
pub fn undo_commit(repo: &Path, made: &str, before: Option<&str>) -> GitResult<()> {
    if operation(repo)?.is_some() {
        return Err(GitError::new("Finish or abort the merge or rebase first."));
    }
    if head(repo).as_deref() != Some(made) {
        return Err(GitError::new("The branch has moved since that commit, so it can't be undone this way. Use Branch history instead."));
    }
    match before {
        Some(oid) => git(repo, &["reset", "--soft", oid], Access::Write).map(|_| ()),
        None => git(repo, &["update-ref", "-d", &format!("refs/heads/{}", branch(repo)?)], Access::Write).map(|_| ()),
    }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReflogEntry {
    pub oid: String,
    /// What moved the branch, e.g. "commit: Fix crash", "reset: moving to HEAD~1", "rebase (finish): ...".
    pub action: String,
    /// Seconds since 1970.
    pub time: i64,
}

/// Where the current branch pointed, newest first.
pub fn branch_reflog(repo: &Path, limit: usize) -> GitResult<(String, Vec<ReflogEntry>)> {
    let name = branch(repo)?;
    let max = format!("-{limit}");
    let reference = format!("refs/heads/{name}");
    let out = git(repo, &["reflog", "show", &max, "--format=%H%x1f%gs%x1f%ct", &reference], Access::Read)?;
    let text = out.text();
    let entries = text.lines().filter_map(|l| {
        let mut f = l.split('\u{1f}');
        Some(ReflogEntry { oid: f.next()?.to_string(), action: f.next()?.to_string(), time: f.next()?.trim().parse().ok()? })
    });
    Ok((name, entries.collect()))
}
