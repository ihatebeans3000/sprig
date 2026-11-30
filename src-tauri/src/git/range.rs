//! Multiple selected commits: combined changes from the oldest commit's parent to the newest commit, multi-commit cherry-pick and revert.

use super::diff::{self, DiffOptions, FileDiff};
use super::runner::{git, Access, GitError, GitResult};
use super::show::parse_name_status;
use super::status::FileChange;
use std::path::Path;

/// Empty tree for comparing against a parentless first commit (the frontend uses the same value).
#[cfg_attr(not(test), allow(dead_code))]
pub const EMPTY_TREE: &str = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

fn check_oid(oid: &str) -> GitResult<()> {
    let ok = (4..=64).contains(&oid.len()) && oid.chars().all(|c| c.is_ascii_hexdigit());
    if ok { Ok(()) } else { Err(GitError::new(format!("Not a commit id: {oid}"))) }
}

pub fn files(repo: &Path, from: &str, to: &str) -> GitResult<Vec<FileChange>> {
    check_oid(from)?;
    check_oid(to)?;
    let out = git(repo, &["diff", "--name-status", "-z", "-M", from, to], Access::Read)?;
    Ok(parse_name_status(&out.text()))
}

/// Per-file added/deleted line counts (same shape as commit details).
pub fn stats(repo: &Path, from: &str, to: &str) -> GitResult<Vec<super::commit_details::FileStat>> {
    check_oid(from)?;
    check_oid(to)?;
    let out = git(repo, &["diff", "--numstat", "-z", "-M", from, to], Access::Read)?;
    Ok(super::commit_details::parse_numstat(&out.text()))
}

pub fn file_diff(repo: &Path, from: &str, to: &str, path: &str, orig_path: Option<&str>, options: DiffOptions) -> GitResult<FileDiff> {
    check_oid(from)?;
    check_oid(to)?;
    let unified = options.unified_arg();
    let mut args = vec!["diff", "--no-color", "--no-ext-diff", "--patch", "-M", &unified];
    if options.ignore_whitespace {
        args.extend(["--ignore-space-change", "--ignore-blank-lines"]);
    }
    args.extend([from, to, "--"]);
    if let Some(o) = orig_path {
        args.push(o);
    }
    args.push(path);
    let mut d = diff::parse(&git(repo, &args, Access::Read)?.stdout);
    d.path = path.to_string();
    Ok(d)
}

/// Applies in the given order (oldest first). On conflict git stops and leaves an in-progress operation (continue/abort).
pub fn cherry_pick_many(repo: &Path, oids: &[String]) -> GitResult<()> {
    oids.iter().try_for_each(|o| check_oid(o))?;
    let mut args = vec!["cherry-pick"];
    args.extend(oids.iter().map(String::as_str));
    git(repo, &args, Access::Write).map(|_| ())
}

/// Creates revert commits in the given order (newest first). Merge commits must be reverted one at a time.
pub fn revert_many(repo: &Path, oids: &[String]) -> GitResult<()> {
    oids.iter().try_for_each(|o| check_oid(o))?;
    let mut args = vec!["revert", "--no-edit"];
    args.extend(oids.iter().map(String::as_str));
    git(repo, &args, Access::Write).map(|_| ())
}
