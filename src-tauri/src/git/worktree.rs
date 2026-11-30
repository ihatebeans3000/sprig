//! Operations that change the working tree directly: discard, per-hunk stage/unstage/discard, conflict handling.
//! All are called only after the user confirms (the frontend shows a confirmation dialog).

use super::diff::{DiffOptions, DiffSource};
use super::runner::{git, run, Access, GitError, GitResult};
use serde::Serialize;
use std::path::Path;

/// Restores tracked files to the index state and deletes new files.
pub fn discard(repo: &Path, tracked: &[String], untracked: &[String]) -> GitResult<()> {
    if !tracked.is_empty() {
        let mut args: Vec<&str> = vec!["restore", "--worktree", "--"];
        args.extend(tracked.iter().map(String::as_str));
        git(repo, &args, Access::Write)?;
    }
    if !untracked.is_empty() {
        let mut args: Vec<&str> = vec!["clean", "-f", "-q", "--"];
        args.extend(untracked.iter().map(String::as_str));
        git(repo, &args, Access::Write)?;
    }
    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum HunkAction {
    /// Stages a working tree hunk into the index.
    Stage,
    /// Unstages a hunk from the index.
    Unstage,
    /// Discards a working tree hunk.
    Discard,
}

/// Builds a patch with just one hunk and applies it with git apply.
pub fn apply_hunk(repo: &Path, path: &str, hunk_index: usize, action: HunkAction, context: u32) -> GitResult<()> {
    let source = if action == HunkAction::Unstage { DiffSource::Staged } else { DiffSource::Unstaged };
    // Regenerate with the same context line count as the displayed diff so hunk indices match.
    let unified = DiffOptions { context, ignore_whitespace: false }.unified_arg();
    let mut diff_args = vec!["diff", "--no-color", "--no-ext-diff", "--patch", &unified];
    if source == DiffSource::Staged {
        diff_args.push("--cached");
    }
    diff_args.extend(["--", path]);
    let raw = git(repo, &diff_args, Access::Read)?.stdout;
    let patch = single_hunk_patch(&raw, hunk_index)
        .ok_or_else(|| GitError::new("That part of the file has changed. Refresh and try again."))?;
    let apply_args: &[&str] = match action {
        HunkAction::Stage => &["apply", "--cached", "--whitespace=nowarn", "-"],
        HunkAction::Unstage => &["apply", "--cached", "--reverse", "--whitespace=nowarn", "-"],
        HunkAction::Discard => &["apply", "--reverse", "--whitespace=nowarn", "-"],
    };
    run(repo, apply_args, Access::Write, Some(&patch), &[0]).map(|_| ())
}

/// Cuts just the file header + the nth hunk out of the raw diff bytes (original bytes such as CRLF kept).
pub fn single_hunk_patch(raw: &[u8], index: usize) -> Option<Vec<u8>> {
    let mut header = Vec::new();
    let mut hunks: Vec<Vec<u8>> = Vec::new();
    for line in raw.split_inclusive(|b| *b == b'\n') {
        if line.starts_with(b"@@") {
            hunks.push(line.to_vec());
        } else if let Some(h) = hunks.last_mut() {
            h.extend_from_slice(line);
        } else {
            header.extend_from_slice(line);
        }
    }
    let hunk = hunks.get(index)?;
    let mut patch = header;
    patch.extend_from_slice(hunk);
    Some(patch)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Side {
    Ours,
    Theirs,
}

/// Resolves a conflicted file to one side's version and marks it resolved.
pub fn resolve_with(repo: &Path, path: &str, side: Side) -> GitResult<()> {
    let flag = if side == Side::Ours { "--ours" } else { "--theirs" };
    git(repo, &["checkout", flag, "--", path], Access::Write)?;
    git(repo, &["add", "--", path], Access::Write).map(|_| ())
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Operation {
    Merge,
    Rebase,
    CherryPick,
    Revert,
}

/// Detects an in-progress operation (merge, rebase, etc.) from marker files in .git.
pub fn operation(repo: &Path) -> GitResult<Option<Operation>> {
    let out = git(repo, &["rev-parse", "--absolute-git-dir"], Access::Read)?;
    let dir = std::path::PathBuf::from(out.text().trim());
    let op = if dir.join("rebase-merge").exists() || dir.join("rebase-apply").exists() {
        Some(Operation::Rebase)
    } else if dir.join("MERGE_HEAD").exists() {
        Some(Operation::Merge)
    } else if dir.join("CHERRY_PICK_HEAD").exists() {
        Some(Operation::CherryPick)
    } else if dir.join("REVERT_HEAD").exists() {
        Some(Operation::Revert)
    } else {
        None
    };
    Ok(op)
}

fn op_command(op: &Operation) -> &'static str {
    match op {
        Operation::Merge => "merge",
        Operation::Rebase => "rebase",
        Operation::CherryPick => "cherry-pick",
        Operation::Revert => "revert",
    }
}

pub fn abort_operation(repo: &Path) -> GitResult<()> {
    let op = operation(repo)?.ok_or_else(|| GitError::new("Nothing is in progress."))?;
    git(repo, &[op_command(&op), "--abort"], Access::Write).map(|_| ())
}

/// Continues after all conflicts are resolved. Doesn't open a commit message editor.
pub fn continue_operation(repo: &Path) -> GitResult<()> {
    let op = operation(repo)?.ok_or_else(|| GitError::new("Nothing is in progress."))?;
    let args: Vec<&str> = match op {
        Operation::Merge => vec!["-c", "core.editor=true", "commit", "--no-edit"],
        _ => vec!["-c", "core.editor=true", op_command(&op), "--continue"],
    };
    git(repo, &args, Access::Write).map(|_| ())
}
