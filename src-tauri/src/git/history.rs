//! Operations on commits: cherry-pick, revert, reset. Plus search (file list, commit search).

use super::log::{self, Commit};
use super::runner::{git, Access, GitError, GitResult};
use std::path::Path;

fn check_oid(oid: &str) -> GitResult<()> {
    let ok = (4..=64).contains(&oid.len()) && oid.chars().all(|c| c.is_ascii_hexdigit());
    if ok { Ok(()) } else { Err(GitError::new(format!("Not a commit id: {oid}"))) }
}

/// How a cherry-pick or revert applies its commits.
#[derive(Debug, Clone, Copy, Default, serde::Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ApplyOptions {
    /// Cherry-pick only: adds "(cherry picked from commit …)" to the message (-x).
    pub record_origin: bool,
    /// Leaves the changes staged instead of committing them (--no-commit).
    pub no_commit: bool,
    /// Merge commits are taken relative to their first parent (-m 1; git 2.21+ accepts it for other commits too).
    pub first_parent: bool,
}

/// git cherry-pick or revert (revert never opens an editor) with the options, then the commits.
pub fn apply_commits(repo: &Path, command: &str, oids: &[String], o: ApplyOptions) -> GitResult<()> {
    oids.iter().try_for_each(|oid| check_oid(oid))?;
    let mut args = vec![command];
    let flags = [(command == "revert", "--no-edit"), (o.record_origin && command == "cherry-pick", "-x"), (o.no_commit, "--no-commit")];
    args.extend(flags.iter().filter(|(on, _)| *on).map(|(_, flag)| *flag));
    if o.first_parent {
        args.extend(["-m", "1"]);
    }
    args.extend(oids.iter().map(String::as_str));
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
