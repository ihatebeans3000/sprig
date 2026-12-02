//! Applying a patch file: to the working files, to the working files and the index, or as commits with their authors and
//! messages (git am, for patches made by git format-patch). A check runs first, so a patch that doesn't fit changes
//! nothing; with three_way, what doesn't apply cleanly is merged and left with conflict markers instead. A failed git am
//! is aborted so the repository isn't left in the middle of one.

use super::runner::{git, run, Access, GitError, GitResult};
use serde::Serialize;
use std::path::Path;

const MAX_BYTES: u64 = 50 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PatchInfo {
    /// Files it changes, as the patch names them.
    pub files: Vec<String>,
    /// Commits in it (format-patch mails); 0 for a plain diff, which can't be applied as commits.
    pub commits: usize,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PatchOutcome {
    /// Files left with conflict markers (three-way only).
    pub conflicts: Vec<String>,
}

fn check_file(file: &str) -> GitResult<()> {
    let meta = std::fs::metadata(file).map_err(|_| GitError::new(format!("Can't read {file}.")))?;
    if !meta.is_file() || meta.len() > MAX_BYTES {
        return Err(GitError::new(format!("{file} isn't a patch file Sprig can read.")));
    }
    Ok(())
}

pub fn inspect(repo: &Path, file: &str) -> GitResult<PatchInfo> {
    check_file(file)?;
    let text = std::fs::read_to_string(file).map_err(|_| GitError::new("The patch isn't text."))?;
    let commits = text.lines().filter(|l| l.starts_with("From ") && l.ends_with(" Mon Sep 17 00:00:00 2001")).count();
    let out = git(repo, &["apply", "--numstat", "-z", "--", file], Access::Read)
        .map_err(|_| GitError::new("This file isn't a patch git can read."))?;
    let files = out.text().split('\0').filter_map(|e| e.splitn(3, '\t').nth(2)).filter(|p| !p.is_empty()).map(str::to_string).collect();
    Ok(PatchInfo { files, commits })
}

/// mode: worktree (changes the files only), index (and stages them), commits (git am).
pub fn apply(repo: &Path, file: &str, mode: &str, three_way: bool) -> GitResult<PatchOutcome> {
    check_file(file)?;
    match mode {
        "worktree" | "index" => apply_diff(repo, file, mode == "index", three_way),
        "commits" => apply_mails(repo, file, three_way),
        _ => Err(GitError::new(format!("Unknown way to apply: {mode}"))),
    }
}

fn apply_diff(repo: &Path, file: &str, index: bool, three_way: bool) -> GitResult<PatchOutcome> {
    let mut check = vec!["apply", "--check"];
    if index || three_way {
        check.push("--index");
    }
    check.extend(["--", file]);
    let fits = git(repo, &check, Access::Read);
    if !three_way {
        fits?;
        let args: &[&str] = if index { &["apply", "--index", "--", file] } else { &["apply", "--", file] };
        return git(repo, args, Access::Write).map(|_| PatchOutcome { conflicts: Vec::new() });
    }
    // --3way works through the index (it stages what applies cleanly) and exits 1 when it leaves conflicts.
    let out = run(repo, &["apply", "--3way", "--", file], Access::Write, None, &[0, 1])?;
    let conflicts = out.stderr.lines().filter_map(|l| l.strip_prefix("Applied patch to '")?.strip_suffix("' with conflicts.")).map(str::to_string).collect::<Vec<_>>();
    if out.code != Some(0) && conflicts.is_empty() {
        return Err(GitError::new(out.stderr.trim().to_string()));
    }
    Ok(PatchOutcome { conflicts })
}

/// Refuses while a git am (or an apply-style rebase) is already going, so the abort after a failure only ever undoes
/// the one started here.
fn apply_mails(repo: &Path, file: &str, three_way: bool) -> GitResult<PatchOutcome> {
    let busy = git(repo, &["rev-parse", "--git-path", "rebase-apply"], Access::Read)?.text();
    if repo.join(busy.trim()).exists() || super::worktree::operation(repo)?.is_some() {
        return Err(GitError::new("Another git am, rebase or merge is in progress. Finish or abort it first."));
    }
    let args: &[&str] = if three_way { &["am", "--3way", "--", file] } else { &["am", "--", file] };
    if let Err(e) = git(repo, args, Access::Write) {
        let _ = git(repo, &["am", "--abort"], Access::Write);
        return Err(GitError::new(format!("{}\nNothing was applied.", e.message.trim())));
    }
    Ok(PatchOutcome { conflicts: Vec::new() })
}
