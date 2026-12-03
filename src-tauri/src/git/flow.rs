//! Git Flow without the git-flow tool: the same settings (gitflow.* in this repository's git config, so git-flow tools
//! read them too) and the same steps. Start makes the branch off develop (feature, release) or main (hotfix). Finish
//! merges it back with a merge commit, tags a release or hotfix on main, and deletes the branch. Finish can run again
//! after a conflict is resolved: steps already done are skipped.

use super::runner::{git, run, Access, GitError, GitResult};
use super::{refs, worktree};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FlowConfig {
    pub main: String,
    pub develop: String,
    pub feature: String,
    pub release: String,
    pub hotfix: String,
    /// Put before a release or hotfix version to make its tag ("v" → v2.4.0).
    pub version_tag: String,
}

const KEYS: [&str; 6] = [
    "gitflow.branch.master", "gitflow.branch.develop", "gitflow.prefix.feature",
    "gitflow.prefix.release", "gitflow.prefix.hotfix", "gitflow.prefix.versiontag",
];

/// None until Git Flow is set up here (both branch names are set). One git call: it runs on every reload.
pub fn read(repo: &Path) -> GitResult<Option<FlowConfig>> {
    let text = git(repo, &["config", "--local", "--get-regexp", r"^gitflow\."], Access::Read).map(|o| o.text()).unwrap_or_default();
    let value = |key: &str| text.lines().find_map(|l| l.split_once(' ').filter(|(k, _)| k.eq_ignore_ascii_case(key)).map(|(_, v)| v.trim().to_string()));
    let v: Vec<Option<String>> = KEYS.iter().map(|k| value(k)).collect();
    let (Some(main), Some(develop)) = (v[0].clone(), v[1].clone()) else { return Ok(None) };
    let or = |i: usize, d: &str| v[i].clone().unwrap_or_else(|| d.to_string());
    Ok(Some(FlowConfig { main, develop, feature: or(2, "feature/"), release: or(3, "release/"), hotfix: or(4, "hotfix/"), version_tag: or(5, "") }))
}

fn exists(repo: &Path, branch: &str) -> bool {
    git(repo, &["rev-parse", "--verify", "--quiet", &format!("refs/heads/{branch}")], Access::Read).is_ok()
}

fn check_prefix(repo: &Path, prefix: &str) -> GitResult<()> {
    if prefix.is_empty() || !prefix.ends_with('/') {
        return Err(GitError::new(format!("A prefix ends with /, like feature/ (got \"{prefix}\").")));
    }
    refs::check_name(repo, &format!("{prefix}x"))
}

/// Saves the settings and makes develop off main if it isn't there yet.
pub fn init(repo: &Path, c: &FlowConfig) -> GitResult<()> {
    refs::check_name(repo, &c.main)?;
    refs::check_name(repo, &c.develop)?;
    [&c.feature, &c.release, &c.hotfix].iter().try_for_each(|p| check_prefix(repo, p))?;
    if !exists(repo, &c.main) {
        return Err(GitError::new(format!("There is no branch {}. Commit something first, or name the branch you release from.", c.main)));
    }
    if !exists(repo, &c.develop) {
        git(repo, &["branch", &c.develop, &c.main], Access::Write)?;
    }
    let values = [&c.main, &c.develop, &c.feature, &c.release, &c.hotfix, &c.version_tag];
    KEYS.iter().zip(values).try_for_each(|(k, v)| git(repo, &["config", "--local", k, v], Access::Write).map(|_| ()))
}

fn config(repo: &Path) -> GitResult<FlowConfig> {
    read(repo)?.ok_or_else(|| GitError::new("Set up Git Flow first."))
}

/// kind: feature, release or hotfix. Makes prefix+name off develop (off main for a hotfix), or off start_at, and
/// switches to it.
pub fn start(repo: &Path, kind: &str, name: &str, start_at: Option<&str>) -> GitResult<String> {
    let c = config(repo)?;
    let (prefix, base) = match kind {
        "feature" => (&c.feature, &c.develop),
        "release" => (&c.release, &c.develop),
        "hotfix" => (&c.hotfix, &c.main),
        _ => return Err(GitError::new(format!("Unknown kind: {kind}"))),
    };
    let branch = format!("{prefix}{}", name.trim());
    refs::check_name(repo, &branch)?;
    let base = start_at.map(str::trim).filter(|s| !s.is_empty()).unwrap_or(base);
    if base.starts_with('-') {
        return Err(GitError::new(format!("Not a place to start from: {base}")));
    }
    git(repo, &["switch", "-c", &branch, base], Access::Write)?;
    Ok(branch)
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FinishOptions {
    /// Release and hotfix: tag main with the version (annotated, with this message). Empty: no tag.
    pub tag_message: String,
    pub delete_branch: bool,
    /// Always a merge commit (--no-ff); off: a fast-forward when possible.
    pub no_ff: bool,
    /// Feature: replay it on develop first (git rebase), so the history stays straight.
    pub rebase: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FinishOutcome {
    pub merged_into: Vec<String>,
    pub tag: Option<String>,
    pub deleted: bool,
}

fn is_merged(repo: &Path, branch: &str, into: &str) -> GitResult<bool> {
    let out = run(repo, &["merge-base", "--is-ancestor", &format!("refs/heads/{branch}"), &format!("refs/heads/{into}")], Access::Read, None, &[0, 1])?;
    Ok(out.code == Some(0))
}

/// Merges unless already merged. A conflict stops here (the merge stays in progress).
fn merge_into(repo: &Path, branch: &str, into: &str, no_ff: bool) -> GitResult<bool> {
    if is_merged(repo, branch, into)? {
        return Ok(false);
    }
    git(repo, &["switch", "-q", into], Access::Write)?;
    let ff = if no_ff { "--no-ff" } else { "--ff" };
    git(repo, &["merge", ff, "--no-edit", "--end-of-options", branch], Access::Write).map_err(|e| {
        GitError::new(format!("Merging {branch} into {into} stopped at a conflict. Resolve it and Continue, then Finish again.\n{}", e.message))
    })?;
    Ok(true)
}

fn check_ready(repo: &Path) -> GitResult<()> {
    if worktree::operation(repo)?.is_some() {
        return Err(GitError::new("A merge or rebase is in progress. Continue or Abort it first."));
    }
    if !git(repo, &["status", "--porcelain", "--untracked-files=no"], Access::Read)?.text().trim().is_empty() {
        return Err(GitError::new("Commit or stash your changes first."));
    }
    Ok(())
}

/// What a flow branch is: (kind, the name after the prefix).
pub fn kind_of<'a>(c: &FlowConfig, branch: &'a str) -> Option<(&'static str, &'a str)> {
    [("feature", &c.feature), ("release", &c.release), ("hotfix", &c.hotfix)]
        .into_iter()
        .find_map(|(k, p)| branch.strip_prefix(p.as_str()).filter(|n| !n.is_empty()).map(|n| (k, n)))
}

/// Where a finished branch goes after main: develop, except that a hotfix goes into the open release branch when there
/// is exactly one, so the release ships with the fix (develop gets it when the release finishes). With several open
/// releases it goes into develop.
pub fn back_merge_target(repo: &Path, c: &FlowConfig, kind: &str) -> GitResult<String> {
    if kind != "hotfix" {
        return Ok(c.develop.clone());
    }
    let pattern = format!("refs/heads/{}", c.release.trim_end_matches('/'));
    let out = git(repo, &["for-each-ref", "--format=%(refname)", &pattern], Access::Read)?.text();
    let releases: Vec<&str> = out.lines().filter_map(|r| r.strip_prefix("refs/heads/")).filter(|b| kind_of(c, b).is_some_and(|(k, _)| k == "release")).collect();
    Ok(match releases.as_slice() {
        [only] => only.to_string(),
        _ => c.develop.clone(),
    })
}

/// Feature: into develop. Release: into main, tag main, into develop. Hotfix: the same, but into the open release
/// instead of develop when there is one. Ends on the branch it went back into.
pub fn finish(repo: &Path, branch: &str, o: &FinishOptions) -> GitResult<FinishOutcome> {
    let c = config(repo)?;
    let (kind, name) = kind_of(&c, branch).ok_or_else(|| GitError::new(format!("{branch} isn't a feature, release or hotfix branch.")))?;
    check_ready(repo)?;
    let mut out = FinishOutcome { merged_into: Vec::new(), tag: None, deleted: false };
    if kind == "feature" && o.rebase && !is_merged(repo, branch, &c.develop)? {
        git(repo, &["rebase", "--end-of-options", &c.develop, branch], Access::Write).map_err(|e| {
            GitError::new(format!("Rebasing {branch} onto {} stopped at a conflict. Resolve it and Continue, then Finish again.\n{}", c.develop, e.message))
        })?;
    }
    if kind != "feature" {
        if merge_into(repo, branch, &c.main, o.no_ff)? {
            out.merged_into.push(c.main.clone());
        }
        out.tag = tag_main(repo, &c, name, &o.tag_message)?;
    }
    let back = back_merge_target(repo, &c, kind)?;
    if merge_into(repo, branch, &back, o.no_ff)? {
        out.merged_into.push(back.clone());
    }
    git(repo, &["switch", "-q", &back], Access::Write)?;
    if o.delete_branch {
        delete_merged(repo, &c, branch, kind, &back)?;
        out.deleted = true;
    }
    Ok(out)
}

/// git branch -d compares a branch with its upstream when it has one, so a pushed branch with newer (or rebased) commits
/// would be refused although develop has them. Checks where it went back (and main for a release or hotfix) instead.
fn delete_merged(repo: &Path, c: &FlowConfig, branch: &str, kind: &str, back: &String) -> GitResult<()> {
    let targets: &[&String] = if kind == "feature" { &[back] } else { &[&c.main, back] };
    for into in targets {
        if !is_merged(repo, branch, into)? {
            return Err(GitError::new(format!("{branch} has commits that {into} doesn't; it was kept.")));
        }
    }
    git(repo, &["branch", "-D", branch], Access::Write).map(|_| ())
}

/// Tags main with the version unless the message is empty or the tag is already there.
fn tag_main(repo: &Path, c: &FlowConfig, version: &str, message: &str) -> GitResult<Option<String>> {
    let tag = format!("{}{version}", c.version_tag);
    if message.trim().is_empty() || git(repo, &["rev-parse", "--verify", "--quiet", &format!("refs/tags/{tag}")], Access::Read).is_ok() {
        return Ok(None);
    }
    refs::create_tag(repo, &tag, &format!("refs/heads/{}", c.main), Some(message))?;
    Ok(Some(tag))
}
