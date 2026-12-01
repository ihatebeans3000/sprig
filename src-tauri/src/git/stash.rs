//! Stash: list, save, apply, pop, drop. Apply, pop and drop take the stash's oid (indexes shift as stashes come and
//! go) and look its index up at the moment of the call. Applying reports conflicts as data: git keeps the stash then,
//! and there is nothing to continue; the conflicts are just resolved in the working tree.

use super::runner::{git, run, Access, GitError, GitResult};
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
    /// The commit it was made on, then git's own commits holding the index and (with -u) the untracked files.
    /// The history graph draws a stash as a line off the first one and leaves the others out.
    pub parents: Vec<String>,
    pub author_name: String,
    pub author_email: String,
}

pub fn list(repo: &Path) -> GitResult<Vec<StashEntry>> {
    let out = git(repo, &["stash", "list", "--format=%gd%x00%H%x00%ct%x00%P%x00%aN%x00%aE%x00%gs"], Access::Read)?;
    Ok(out.text().lines().filter_map(parse_entry).collect())
}

fn parse_entry(line: &str) -> Option<StashEntry> {
    let f: Vec<&str> = line.splitn(7, '\0').collect();
    let index = f.first()?.trim_start_matches("stash@{").trim_end_matches('}').parse().ok()?;
    Some(StashEntry {
        index,
        oid: f.get(1)?.to_string(),
        created_at: f.get(2)?.parse().unwrap_or(0),
        parents: f.get(3)?.split(' ').filter(|p| !p.is_empty()).map(str::to_string).collect(),
        author_name: f.get(4)?.to_string(),
        author_email: f.get(5)?.to_string(),
        message: f.get(6).unwrap_or(&"").to_string(),
    })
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

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Applied {
    /// Files left with conflicts; empty when it applied cleanly. With conflicts git keeps the stash, even on pop.
    pub conflicts: Vec<String>,
}

/// Index of the stash with this oid right now.
pub fn index_of(repo: &Path, oid: &str) -> GitResult<u32> {
    let found = list(repo)?.into_iter().find(|s| s.oid == oid).map(|s| s.index);
    found.ok_or_else(|| GitError::new("That stash is no longer in the stash list."))
}

fn stash_ref(repo: &Path, oid: &str) -> GitResult<String> {
    Ok(format!("stash@{{{}}}", index_of(repo, oid)?))
}

/// "a", "a and b", "a, b and 2 more"
pub(crate) fn name_list(files: &[String]) -> String {
    match files {
        [] => "some files".into(),
        [a] => a.clone(),
        [a, b] => format!("{a} and {b}"),
        [a, b, rest @ ..] => format!("{a}, {b} and {} more", rest.len()),
    }
}

/// The tab-indented file lines git prints under an error.
pub(crate) fn listed_files(message: &str) -> Vec<String> {
    message.lines().filter_map(|l| l.strip_prefix('\t')).filter(|f| !f.is_empty()).map(String::from).collect()
}

/// New files in the stash that already exist here. git would apply the rest and then stop half way, so refuse first.
fn refuse_taken_new_files(repo: &Path, stash: &str) -> GitResult<()> {
    let untracked = format!("{stash}^3");
    if git(repo, &["rev-parse", "--verify", "--quiet", &untracked], Access::Read).is_err() {
        return Ok(());
    }
    let out = git(repo, &["ls-tree", "-r", "-z", "--name-only", &untracked], Access::Read)?;
    let text = out.text();
    let taken: Vec<String> = text.split('\0').filter(|p| !p.is_empty() && repo.join(p).symlink_metadata().is_ok()).map(String::from).collect();
    if taken.is_empty() {
        return Ok(());
    }
    let verb = if taken.len() == 1 { "exists" } else { "exist" };
    Err(GitError::new(format!("The stash has new files that already {verb} here: {}. Move or delete them first. Nothing was changed.", name_list(&taken))))
}

/// git's refusal because uncommitted changes to the same files would be overwritten, in plain words.
fn explain(e: GitError) -> GitError {
    if !e.message.contains("would be overwritten by merge") {
        return e;
    }
    let files = name_list(&listed_files(&e.message));
    GitError::new(format!("Your uncommitted changes to {files} would be overwritten. Commit or stash them first. Nothing was changed, and the stash is kept."))
}

fn unmerged(repo: &Path) -> GitResult<Vec<String>> {
    let out = git(repo, &["diff", "--name-only", "--diff-filter=U", "-z"], Access::Read)?;
    Ok(out.text().split('\0').filter(|p| !p.is_empty()).map(String::from).collect())
}

/// Applies (or pops) the stash. Exit 1 with unmerged files is a conflict, not a failure. Refused while other
/// conflicts are unresolved, so any unmerged file afterwards comes from this stash.
pub fn apply(repo: &Path, oid: &str, pop: bool) -> GitResult<Applied> {
    let r = stash_ref(repo, oid)?;
    if !unmerged(repo)?.is_empty() {
        return Err(GitError::new("Resolve the current conflicts first, then apply the stash. Nothing was changed."));
    }
    refuse_taken_new_files(repo, &r)?;
    let out = run(repo, &["stash", if pop { "pop" } else { "apply" }, &r], Access::Write, None, &[0, 1]).map_err(explain)?;
    if out.code != Some(1) {
        return Ok(Applied { conflicts: vec![] });
    }
    let conflicts = unmerged(repo)?;
    if conflicts.is_empty() {
        let why = if out.stderr.is_empty() { out.text() } else { out.stderr.clone() };
        return Err(GitError::new(why.trim().to_string()));
    }
    Ok(Applied { conflicts })
}

/// Pops exactly this stash, staged changes back as staged (undoes a stash that was just made).
pub fn pop_exact(repo: &Path, oid: &str) -> GitResult<()> {
    let r = stash_ref(repo, oid)?;
    git(repo, &["stash", "pop", "--index", &r], Access::Write).map(|_| ())
}

pub fn drop(repo: &Path, oid: &str) -> GitResult<()> {
    let r = stash_ref(repo, oid)?;
    git(repo, &["stash", "drop", &r], Access::Write).map(|_| ())
}
