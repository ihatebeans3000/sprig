//! fetch · pull · push. Auth is left to the user's existing credential helper / SSH agent.
//! Never prompts (GIT_TERMINAL_PROMPT=0). On failure, returns git's message as is.

use super::runner::{failure, git, run, Access, GitError, GitResult};
use super::tag_moves::{self, MovedTag};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Remote {
    pub name: String,
    pub url: String,
    /// The URL with an SSH host alias (~/.ssh/config Host) replaced by the real host name; None when it has none.
    pub resolved_url: Option<String>,
}

pub fn list(repo: &Path) -> GitResult<Vec<Remote>> {
    let out = git(repo, &["remote", "-v"], Access::Read)?;
    let mut remotes: Vec<Remote> = Vec::new();
    for line in out.text().lines() {
        let mut parts = line.split_whitespace();
        let (Some(name), Some(url)) = (parts.next(), parts.next()) else { continue };
        if !remotes.iter().any(|r| r.name == name) {
            remotes.push(Remote { name: name.to_string(), url: url.to_string(), resolved_url: super::ssh_alias::resolved_url(url) });
        }
    }
    Ok(remotes)
}

/// What a fetch brought: git's last line, and tags a server made again on another commit (kept as yours, tag_moves.rs).
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Fetched {
    pub summary: String,
    pub moved_tags: Vec<MovedTag>,
}

/// Fetches from all remotes and prunes deleted remote branches. Tags a server moved don't make it fail: everything else
/// came in, and they are listed. Any other failure is fetch's error as before.
pub fn fetch(repo: &Path) -> GitResult<Fetched> {
    let args = ["fetch", "--all", "--prune", "--tags", "--no-progress"];
    let out = run(repo, &args, Access::Write, None, &[0, 1])?;
    if out.code == Some(0) {
        return Ok(Fetched { summary: summary(&out.stderr, "Already up to date."), moved_tags: Vec::new() });
    }
    let remotes = list(repo)?;
    let parsed = tag_moves::parse(&out.stderr, (remotes.len() == 1).then(|| remotes[0].name.as_str()));
    if parsed.has_other_errors || parsed.moved.is_empty() {
        return Err(failure(&args, &out.stdout, out.stderr, out.code));
    }
    Ok(Fetched { summary: String::new(), moved_tags: parsed.moved })
}

pub fn pull(repo: &Path, rebase: bool) -> GitResult<String> {
    let mode = if rebase { "--rebase" } else { "--no-rebase" };
    let out = git(repo, &["pull", mode, "--no-edit", "--no-progress"], Access::Write)?;
    Ok(summary(&format!("{}\n{}", out.text(), out.stderr), "Pulled."))
}

/// Force pushes use --force-with-lease: refused if the server moved past the remote-tracking branch. That branch moves with
/// the background fetch too, so the dialog's push adds --force-if-includes (git 2.30+): the remote tip must also have
/// been in the local branch at some point.
/// Pushes the current branch. Without an upstream, creates it under the same name on one remote (origin first) and links it.
pub fn push(repo: &Path, force_with_lease: bool) -> GitResult<String> {
    let branch = current_branch(repo)?;
    let has_upstream = git(repo, &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"], Access::Read).is_ok();
    let mut args = vec!["push", "--no-progress"];
    if force_with_lease {
        args.push("--force-with-lease");
    }
    let remote;
    if !has_upstream {
        remote = default_remote(repo)?;
        args.extend(["--set-upstream", remote.as_str(), branch.as_str()]);
    }
    let out = run(repo, &args, Access::Write, None, &[0])?;
    Ok(summary(&out.stderr, "Pushed."))
}

/// The push dialog: which local branch, to which remote, under which name there, and how.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PushOptions {
    pub branch: String,
    pub remote: String,
    /// The branch's name on the remote; empty means the same name.
    pub target: String,
    /// --force-with-lease: replaces the remote branch only if it is still what the last fetch saw.
    pub force: bool,
    /// Every tag too (--tags).
    pub tags: bool,
    /// Makes remote/target the branch's upstream (--set-upstream).
    pub track: bool,
}

pub fn push_branch(repo: &Path, o: &PushOptions) -> GitResult<String> {
    ensure_remote(repo, &o.remote)?;
    super::refs::check_name(repo, &o.branch)?;
    let target = if o.target.trim().is_empty() { o.branch.as_str() } else { o.target.trim() };
    super::refs::check_name(repo, target)?;
    let spec = format!("refs/heads/{}:refs/heads/{target}", o.branch);
    let mut args = vec!["push", "--no-progress"];
    if o.force {
        args.push("--force-with-lease");
        // git checks this against the local branch named like the target, so only when the names match.
        if target == o.branch {
            args.push("--force-if-includes");
        }
    }
    let flags = [(o.tags, "--tags"), (o.track, "--set-upstream")];
    args.extend(flags.iter().filter(|(on, _)| *on).map(|(_, flag)| *flag));
    args.extend([o.remote.as_str(), spec.as_str()]);
    let out = run(repo, &args, Access::Write, None, &[0])?;
    Ok(summary(&out.stderr, "Pushed."))
}

/// Pulls one remote branch into the current one. autostash: local changes are stashed first and put back after.
pub fn pull_from(repo: &Path, remote: &str, branch: &str, rebase: bool, autostash: bool) -> GitResult<String> {
    ensure_remote(repo, remote)?;
    super::refs::check_name(repo, branch)?;
    let mut args = vec!["pull", if rebase { "--rebase" } else { "--no-rebase" }, "--no-edit", "--no-progress"];
    if autostash {
        args.push("--autostash");
    }
    args.extend([remote, branch]);
    let out = git(repo, &args, Access::Write)?;
    Ok(summary(&format!("{}\n{}", out.text(), out.stderr), "Pulled."))
}

fn current_branch(repo: &Path) -> GitResult<String> {
    let out = git(repo, &["symbolic-ref", "--short", "-q", "HEAD"], Access::Read)
        .map_err(|_| GitError::new("You are not on a branch. Check out a branch before pushing."))?;
    Ok(out.text().trim().to_string())
}

fn default_remote(repo: &Path) -> GitResult<String> {
    let remotes = list(repo)?;
    if remotes.iter().any(|r| r.name == "origin") {
        return Ok("origin".into());
    }
    remotes
        .into_iter()
        .next()
        .map(|r| r.name)
        .ok_or_else(|| GitError::new("This repository has no remote. Add one before pushing."))
}

/// Uses the last meaningful line git left on stderr as the result message.
fn summary(text: &str, fallback: &str) -> String {
    text.lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with("hint:"))
        .last()
        .unwrap_or(fallback)
        .to_string()
}

/// Name of the remote the current branch tracks (None if none). Used to pick avatars and links based on this remote.
pub fn current_remote(repo: &Path) -> Option<String> {
    let branch = git(repo, &["symbolic-ref", "--short", "-q", "HEAD"], Access::Read).ok()?.text().trim().to_string();
    let key = format!("branch.{branch}.remote");
    let name = git(repo, &["config", "--get", &key], Access::Read).ok()?.text().trim().to_string();
    (!name.is_empty() && name != ".").then_some(name)
}

/// Remote name: only letters, digits, `.`, `_`, `-`, not starting with `-` or `.` (so it isn't read as an option or hidden name).
fn check_remote_name(name: &str) -> GitResult<()> {
    let ok = !name.is_empty()
        && !name.starts_with(['-', '.'])
        && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'));
    if ok { Ok(()) } else { Err(GitError::new(format!("\"{name}\" can't be a remote name. Use letters, numbers, dots, dashes or underscores."))) }
}

fn check_url(url: &str) -> GitResult<()> {
    if url.trim().is_empty() || url.trim().starts_with('-') {
        return Err(GitError::new("Enter the remote URL, for example https://host/group/repo.git or git@host:group/repo.git."));
    }
    Ok(())
}

pub fn add(repo: &Path, name: &str, url: &str) -> GitResult<()> {
    check_remote_name(name)?;
    check_url(url)?;
    git(repo, &["remote", "add", "--", name, url.trim()], Access::Write).map(|_| ())
}

/// Changes the URL, and the name if it changed (remote-tracking branches move along).
pub fn edit(repo: &Path, name: &str, new_name: &str, url: &str) -> GitResult<()> {
    check_remote_name(new_name)?;
    check_url(url)?;
    git(repo, &["remote", "set-url", "--", name, url.trim()], Access::Write)?;
    if new_name != name {
        git(repo, &["remote", "rename", "--", name, new_name], Access::Write)?;
    }
    Ok(())
}

/// Removes only the remote's settings and its remote-tracking branches. Nothing happens on the server.
pub fn remove(repo: &Path, name: &str) -> GitResult<()> {
    git(repo, &["remote", "remove", "--", name], Access::Write).map(|_| ())
}

pub(super) fn ensure_remote(repo: &Path, name: &str) -> GitResult<()> {
    if list(repo)?.iter().any(|r| r.name == name) { Ok(()) } else { Err(GitError::new(format!("There is no remote named {name}."))) }
}

/// Deletes one remote-tracking branch (the copy in this repository). The server is untouched.
pub fn delete_tracking(repo: &Path, name: &str) -> GitResult<()> {
    if name.trim().is_empty() || name.starts_with('-') {
        return Err(GitError::new(format!("Not a remote branch: {name}")));
    }
    let full = format!("refs/remotes/{name}");
    git(repo, &["show-ref", "--verify", "--quiet", &full], Access::Read).map_err(|_| GitError::new(format!("Not a remote branch: {name}")))?;
    git(repo, &["update-ref", "-d", &full], Access::Write).map(|_| ())
}

/// Deletes all remote-tracking branches left under this remote name (cleans up copies left after the remote's settings were removed). Returns the count deleted.
pub fn delete_all_tracking(repo: &Path, remote: &str) -> GitResult<usize> {
    check_remote_name(remote)?;
    let out = git(repo, &["for-each-ref", "--format=%(refname)", &format!("refs/remotes/{remote}/")], Access::Read)?;
    let refs: Vec<String> = out.text().lines().map(str::to_string).filter(|r| !r.is_empty()).collect();
    for r in &refs {
        git(repo, &["update-ref", "-d", r], Access::Write)?;
    }
    Ok(refs.len())
}

/// Deletes the branch on the server (git push <remote> --delete <branch>).
pub fn delete_on_remote(repo: &Path, remote: &str, branch: &str) -> GitResult<String> {
    ensure_remote(repo, remote)?;
    super::refs::check_name(repo, branch)?;
    let out = run(repo, &["push", "--no-progress", "--delete", remote, branch], Access::Write, None, &[0])?;
    Ok(summary(&out.stderr, "Deleted on the server."))
}

/// Sends one tag to the server (git push <remote> refs/tags/<name>). Spelled out in full so a branch of the same name isn't meant.
pub fn push_tag(repo: &Path, remote: &str, name: &str) -> GitResult<String> {
    ensure_remote(repo, remote)?;
    super::refs::check_tag_name(repo, name)?;
    let spec = format!("refs/tags/{name}:refs/tags/{name}");
    let out = run(repo, &["push", "--no-progress", remote, &spec], Access::Write, None, &[0])?;
    Ok(summary(&out.stderr, &format!("Pushed {name} to {remote}.")))
}

/// Deletes a tag on the server. One the server doesn't have counts as deleted (the goal is that it isn't there).
pub fn delete_tag_on_remote(repo: &Path, remote: &str, name: &str) -> GitResult<String> {
    ensure_remote(repo, remote)?;
    super::refs::check_tag_name(repo, name)?;
    let full = format!("refs/tags/{name}");
    let out = run(repo, &["push", "--no-progress", "--delete", remote, &full], Access::Write, None, &[0, 1])?;
    if out.code != Some(0) && !out.stderr.contains("remote ref does not exist") {
        return Err(GitError::new(out.stderr.trim().to_string()));
    }
    Ok(format!("Deleted {name} on {remote}."))
}

/// Prunes copies of branches already deleted on the server (git remote prune).
pub fn prune(repo: &Path, remote: &str) -> GitResult<String> {
    ensure_remote(repo, remote)?;
    let out = git(repo, &["remote", "prune", "--", remote], Access::Write)?;
    let pruned = out.text().lines().filter(|l| l.contains("[pruned]")).count();
    Ok(if pruned == 0 { "Nothing to prune.".into() } else { format!("Pruned {pruned} branch(es).") })
}
