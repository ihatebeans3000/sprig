//! Operations that change the repository. Phase one has only per-file stage/unstage and commit.
//! Discard, reset, force push and line-level stage are deliberately left out.

use super::runner::{git, run, Access, GitError, GitResult};
use std::path::Path;

pub fn stage(repo: &Path, paths: &[String]) -> GitResult<()> {
    if paths.is_empty() {
        return Ok(());
    }
    // -A also picks up deleted files.
    let mut args: Vec<&str> = vec!["add", "-A", "--"];
    args.extend(paths.iter().map(String::as_str));
    git(repo, &args, Access::Write)?;
    Ok(())
}

pub fn unstage(repo: &Path, paths: &[String]) -> GitResult<()> {
    if paths.is_empty() {
        return Ok(());
    }
    let unborn = git(repo, &["rev-parse", "--verify", "--quiet", "HEAD"], Access::Read).is_err();
    let mut args: Vec<&str> = if unborn {
        // Before the first commit there's no HEAD to reset to, so just remove from the index.
        vec!["rm", "--cached", "-r", "-q", "--ignore-unmatch", "--"]
    } else {
        vec!["restore", "--staged", "--"]
    };
    args.extend(paths.iter().map(String::as_str));
    git(repo, &args, Access::Write)?;
    Ok(())
}

/// The message goes via stdin (safe for multi-line and non-ASCII text). Returns the new commit hash on success.
pub fn commit(repo: &Path, message: &str, amend: bool) -> GitResult<String> {
    let is_empty = message.trim().is_empty();
    if is_empty && !amend {
        return Err(GitError::new("Enter a commit message"));
    }
    if amend && is_empty {
        // Amending with an empty message keeps the previous message.
        run(repo, &["commit", "--amend", "--no-edit"], Access::Write, None, &[0])?;
    } else {
        let mut args = vec!["commit", "--file=-"];
        if amend {
            args.push("--amend");
        }
        run(repo, &args, Access::Write, Some(message.as_bytes()), &[0])?;
    }
    let out = git(repo, &["rev-parse", "HEAD"], Access::Read)?;
    Ok(out.text().trim().to_string())
}

/// The message git prepared for the next commit: MERGE_MSG (a merge, revert or cherry-pick stopped before committing,
/// often on a conflict) or SQUASH_MSG (a squash merge). Comment lines, like the list of conflicts, are left out. None
/// when there is none, or during a rebase (its Continue writes the message).
pub fn prepared_message(repo: &Path) -> GitResult<Option<String>> {
    if matches!(super::worktree::operation(repo)?, Some(super::worktree::Operation::Rebase)) {
        return Ok(None);
    }
    let dir = git(repo, &["rev-parse", "--absolute-git-dir"], Access::Read)?.text().trim().to_string();
    for name in ["MERGE_MSG", "SQUASH_MSG"] {
        let Ok(text) = std::fs::read_to_string(Path::new(&dir).join(name)) else { continue };
        let message = text.lines().filter(|l| !l.starts_with('#')).collect::<Vec<_>>().join("\n").trim().to_string();
        if !message.is_empty() {
            return Ok(Some(message));
        }
    }
    Ok(None)
}
