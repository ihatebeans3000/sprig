//! Stash: list, save, apply, pop, drop.

use super::runner::{git, Access, GitError, GitResult};
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StashEntry {
    /// 0-based. stash@{index}.
    pub index: u32,
    pub oid: String,
    pub created_at: i64,
    pub message: String,
}

pub fn list(repo: &Path) -> GitResult<Vec<StashEntry>> {
    let out = git(repo, &["stash", "list", "--format=%gd%x00%H%x00%ct%x00%gs"], Access::Read)?;
    Ok(out
        .text()
        .lines()
        .filter_map(|l| {
            let f: Vec<&str> = l.splitn(4, '\0').collect();
            let index = f.first()?.trim_start_matches("stash@{").trim_end_matches('}').parse().ok()?;
            Some(StashEntry {
                index,
                oid: f.get(1)?.to_string(),
                created_at: f.get(2)?.parse().unwrap_or(0),
                message: f.get(3).unwrap_or(&"").to_string(),
            })
        })
        .collect())
}

/// Includes untracked files (-u). The message may be empty. With paths, only those files are stashed.
pub fn save(repo: &Path, message: &str, include_untracked: bool, paths: &[String]) -> GitResult<()> {
    let mut args = vec!["stash", "push"];
    if include_untracked {
        args.push("--include-untracked");
    }
    if !message.trim().is_empty() {
        args.extend(["-m", message]);
    }
    if !paths.is_empty() {
        args.push("--");
        args.extend(paths.iter().map(String::as_str));
    }
    let out = git(repo, &args, Access::Write)?;
    if out.text().contains("No local changes to save") {
        return Err(GitError::new("There are no changes to stash."));
    }
    Ok(())
}

pub fn apply(repo: &Path, index: u32, pop: bool) -> GitResult<()> {
    let r = format!("stash@{{{index}}}");
    git(repo, &["stash", if pop { "pop" } else { "apply" }, &r], Access::Write).map(|_| ())
}

pub fn drop(repo: &Path, index: u32) -> GitResult<()> {
    let r = format!("stash@{{{index}}}");
    git(repo, &["stash", "drop", &r], Access::Write).map(|_| ())
}
