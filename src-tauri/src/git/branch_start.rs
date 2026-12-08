//! Where the current branch started from a base branch (the last commit they share, their merge base), for showing
//! everything the branch has changed in the Files view ("Changes since develop"). Unless one is picked, the base is
//! Git Flow's (develop for a feature branch, main for a release or hotfix), then the remote's default branch, then
//! develop, main or master.

use super::flow;
use super::runner::{git, run, Access};
use super::show::parse_name_status;
use super::status::FileChange;
use super::{GitError, GitResult};
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BranchStart {
    /// The branch compared with, as git names it (develop, origin/develop).
    pub base: String,
    /// The last commit this branch shares with it.
    pub oid: String,
    /// Files changed since then in the working tree, committed on this branch or not yet. Untracked files aren't here.
    pub files: Vec<FileChange>,
}

const COMMON_BASES: [&str; 3] = ["develop", "main", "master"];

fn check_ref(name: &str) -> GitResult<()> {
    if name.is_empty() || name.starts_with('-') || name.contains(char::is_whitespace) || name.contains("..") {
        return Err(GitError::new(format!("Not a branch name: {name}")));
    }
    Ok(())
}

fn resolves(repo: &Path, name: &str) -> bool {
    git(repo, &["rev-parse", "--verify", "--quiet", &format!("{name}^{{commit}}")], Access::Read).is_ok()
}

fn current_branch(repo: &Path) -> Option<String> {
    let out = run(repo, &["symbolic-ref", "-q", "--short", "HEAD"], Access::Read, None, &[0, 1]).ok()?;
    Some(out.text().trim().to_string()).filter(|b| !b.is_empty())
}

/// origin first, then the rest in git's order.
fn remotes(repo: &Path) -> Vec<String> {
    let text = git(repo, &["remote"], Access::Read).map(|o| o.text()).unwrap_or_default();
    let mut names: Vec<String> = text.lines().map(str::trim).filter(|l| !l.is_empty()).map(str::to_string).collect();
    names.sort_by_key(|n| n != "origin");
    names
}

/// develop for a feature branch, main for a release or hotfix (Git Flow set up here).
fn flow_base(repo: &Path, branch: Option<&str>) -> Option<String> {
    let c = flow::read(repo).ok()??;
    let branch = branch?;
    let base = if branch.starts_with(&c.feature) { c.develop } else if branch.starts_with(&c.release) || branch.starts_with(&c.hotfix) { c.main } else { return None };
    resolves(repo, &base).then_some(base)
}

/// The branch a remote's HEAD points at (origin/develop), as set by clone or `git remote set-head`.
fn remote_head(repo: &Path) -> Option<String> {
    remotes(repo).iter().find_map(|r| {
        let out = run(repo, &["symbolic-ref", "-q", "--short", &format!("refs/remotes/{r}/HEAD")], Access::Read, None, &[0, 1]).ok()?;
        Some(out.text().trim().to_string()).filter(|b| !b.is_empty() && resolves(repo, b))
    })
}

/// develop, main or master: a local one (other than the current branch), else one on a remote.
fn common_base(repo: &Path, current: Option<&str>) -> Option<String> {
    let local = COMMON_BASES.iter().find(|b| Some(**b) != current && resolves(repo, &format!("refs/heads/{b}"))).map(|b| b.to_string());
    local.or_else(|| {
        let remotes = remotes(repo);
        COMMON_BASES.iter().flat_map(|b| remotes.iter().map(move |r| format!("{r}/{b}"))).find(|name| resolves(repo, &format!("refs/remotes/{name}")))
    })
}

pub fn default_base(repo: &Path) -> GitResult<String> {
    let current = current_branch(repo);
    flow_base(repo, current.as_deref())
        .or_else(|| remote_head(repo))
        .or_else(|| common_base(repo, current.as_deref()))
        .ok_or_else(|| GitError::new("Found no branch to compare with (develop, main or master). Pick one."))
}

/// The merge base with `base` (or the default one) and the files changed since.
pub fn find(repo: &Path, base: Option<&str>) -> GitResult<BranchStart> {
    if !resolves(repo, "HEAD") {
        return Err(GitError::new("There are no commits yet."));
    }
    let base = match base {
        Some(b) => { check_ref(b)?; b.to_string() }
        None => default_base(repo)?,
    };
    if !resolves(repo, &base) {
        return Err(GitError::new(format!("There is no branch {base}.")));
    }
    let oid = run(repo, &["merge-base", "HEAD", &base], Access::Read, None, &[0, 1])?.text().trim().to_string();
    if oid.is_empty() {
        return Err(GitError::new(format!("This branch shares no commit with {base}.")));
    }
    let changed = git(repo, &["diff", "--name-status", "-z", "-M", &oid, "--"], Access::Read)?;
    Ok(BranchStart { base, oid, files: parse_name_status(&changed.text()) })
}
