//! Reads `git worktree list --porcelain` (the sidebar's Worktrees section), and removes a linked working tree.

use super::runner::{git, Access, GitError, GitResult};
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Worktree {
    pub path: String,
    /// Branch name without `refs/heads/`. None for a detached HEAD.
    pub branch: Option<String>,
    pub head: String,
    /// The working tree the repository was created with (the rest come from `git worktree add`).
    pub is_main: bool,
    pub is_locked: bool,
    /// Folder is gone, so `git worktree prune` can remove it.
    pub is_prunable: bool,
}

fn apply_line(wt: &mut Worktree, line: &str) {
    let (key, value) = line.split_once(' ').unwrap_or((line, ""));
    match key {
        "HEAD" => wt.head = value.to_string(),
        "branch" => wt.branch = Some(value.strip_prefix("refs/heads/").unwrap_or(value).to_string()),
        "locked" => wt.is_locked = true,
        "prunable" => wt.is_prunable = true,
        _ => {}
    }
}

/// Each blank-line-separated block is one working tree. The first block is the main working tree. bare is skipped.
pub fn parse(text: &str) -> Vec<Worktree> {
    let mut list = Vec::new();
    for block in text.split("\n\n").filter(|b| !b.trim().is_empty()) {
        let mut lines = block.lines();
        let Some(path) = lines.next().and_then(|l| l.strip_prefix("worktree ")) else { continue };
        let mut wt = Worktree { path: path.to_string(), is_main: list.is_empty(), ..Default::default() };
        let mut is_bare = false;
        for line in lines {
            is_bare |= line == "bare";
            apply_line(&mut wt, line);
        }
        if !is_bare {
            list.push(wt);
        }
    }
    list
}

pub fn list(repo: &Path) -> GitResult<Vec<Worktree>> {
    let out = git(repo, &["worktree", "list", "--porcelain"], Access::Read)?;
    Ok(parse(&out.text()))
}

/// Removes a linked working tree and its folder. Git refuses while it has uncommitted changes or new files unless
/// `force` (they're lost), and refuses a locked one either way. A folder already gone is pruned from the list instead.
pub fn remove(repo: &Path, path: &str, force: bool) -> GitResult<()> {
    let tree = list(repo)?.into_iter().find(|w| w.path == path).ok_or_else(|| GitError::new(format!("{path} isn't a worktree of this repository.")))?;
    if tree.is_main {
        return Err(GitError::new("The main working tree can't be removed."));
    }
    if tree.is_prunable || !Path::new(path).exists() {
        git(repo, &["worktree", "prune"], Access::Write)?;
        return Ok(());
    }
    let args: &[&str] = if force { &["worktree", "remove", "--force", path] } else { &["worktree", "remove", path] };
    git(repo, args, Access::Write)?;
    Ok(())
}
