//! Operations on commits: cherry-pick, revert, reset. Plus search (file list, commit search).

use super::log::{self, Commit};
use super::runner::{git, Access, GitError, GitResult};
use std::path::Path;

fn check_oid(oid: &str) -> GitResult<()> {
    let ok = (4..=64).contains(&oid.len()) && oid.chars().all(|c| c.is_ascii_hexdigit());
    if ok { Ok(()) } else { Err(GitError::new(format!("Not a commit id: {oid}"))) }
}

pub fn cherry_pick(repo: &Path, oid: &str) -> GitResult<()> {
    check_oid(oid)?;
    git(repo, &["cherry-pick", oid], Access::Write).map(|_| ())
}

/// Creates the revert commit right away. Merge commits revert against the first parent (-m 1).
pub fn revert(repo: &Path, oid: &str, is_merge: bool) -> GitResult<()> {
    check_oid(oid)?;
    let mut args = vec!["revert", "--no-edit"];
    if is_merge {
        args.extend(["-m", "1"]);
    }
    args.push(oid);
    git(repo, &args, Access::Write).map(|_| ())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ResetMode {
    Soft,
    Mixed,
    Hard,
    /// Moves the branch but keeps local changes; refuses if a changed file would be overwritten.
    Keep,
}

/// Moves the current branch to a commit. hard discards work, so the frontend confirms twice.
pub fn reset(repo: &Path, oid: &str, mode: ResetMode) -> GitResult<()> {
    check_oid(oid)?;
    let flag = match mode {
        ResetMode::Soft => "--soft",
        ResetMode::Mixed => "--mixed",
        ResetMode::Hard => "--hard",
        ResetMode::Keep => "--keep",
    };
    git(repo, &["reset", flag, oid], Access::Write).map(|_| ())
}

/// All tracked file paths (for the search box). If too many, truncated to the first ones.
pub fn tracked_files(repo: &Path, limit: usize) -> GitResult<Vec<String>> {
    let out = git(repo, &["ls-files", "-z", "--cached"], Access::Read)?;
    Ok(out.text().split('\0').filter(|p| !p.is_empty()).take(limit).map(str::to_string).collect())
}

/// Finds commits by message, author or hash. Searches all branches.
pub fn search_commits(repo: &Path, query: &str, limit: u32) -> GitResult<Vec<Commit>> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let mut found = Vec::new();
    if q.len() >= 4 && q.chars().all(|c| c.is_ascii_hexdigit()) {
        if let Ok(mut hit) = log::read_revs(repo, &[&format!("{q}^{{commit}}")], 1) {
            found.append(&mut hit);
        }
    }
    let grep = format!("--grep={q}");
    let author = format!("--author={q}");
    for filter in [&grep, &author] {
        let mut hits = log::read_filtered(repo, &["--exclude=refs/stash", "--all", "-i", "--fixed-strings", filter], limit)?;
        found.append(&mut hits);
    }
    found.dedup_by(|a, b| a.oid == b.oid);
    let mut seen = std::collections::HashSet::new();
    found.retain(|c| seen.insert(c.oid.clone()));
    found.truncate(limit as usize);
    Ok(found)
}
