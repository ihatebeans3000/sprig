//! Switching branches (or to a commit) when uncommitted changes are in the way. git refuses to switch if it would
//! overwrite them; that refusal comes back as `blocked` with the files, not as an error, so the app can offer to stash
//! first. `stash_and_switch` stashes, switches, and if the switch still fails puts that exact stash back (staged stays
//! staged).

use super::refs;
use super::runner::{git, Access, GitError, GitResult};
use super::stash;
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Blocked {
    /// The files git listed, relative to the repository.
    pub files: Vec<String>,
    /// New (untracked) files are in the way, so the stash has to include new files.
    pub untracked: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SwitchOutcome {
    pub blocked: Option<Blocked>,
}

/// What to switch to: a branch (a remote branch gets a local tracking branch) or a commit (detached HEAD).
pub enum Target<'a> {
    Branch { name: &'a str, remote: bool },
    Commit(&'a str),
}

fn run_switch(repo: &Path, target: &Target) -> GitResult<()> {
    match target {
        Target::Branch { name, remote } => refs::checkout(repo, name, *remote),
        Target::Commit(oid) => refs::checkout_commit(repo, oid),
    }
}

/// git's refusal to switch (LANG=C) because uncommitted changes would be overwritten, with the files it listed.
pub fn blocked_by(message: &str) -> Option<Blocked> {
    let tracked = message.contains("Your local changes to the following files would be overwritten by checkout");
    let untracked = message.contains("untracked working tree files would be overwritten by checkout");
    (tracked || untracked).then(|| Blocked { files: stash::listed_files(message), untracked })
}

/// Switches. A refusal because of uncommitted changes comes back as `blocked` instead of an error.
pub fn switch(repo: &Path, target: &Target) -> GitResult<SwitchOutcome> {
    match run_switch(repo, target) {
        Ok(()) => Ok(SwitchOutcome { blocked: None }),
        Err(e) => blocked_by(&e.message).map(|b| SwitchOutcome { blocked: Some(b) }).ok_or(e),
    }
}

/// Switches and throws away the uncommitted changes: tracked changes are reset, and the new files git listed as in the
/// way (`in_the_way`) are removed first, since --discard-changes leaves new files alone. The caller keeps a backup first.
pub fn discard_and_switch(repo: &Path, target: &Target, in_the_way: &[String]) -> GitResult<()> {
    if !in_the_way.is_empty() {
        let mut args = vec!["clean", "-f", "-q", "--"];
        args.extend(in_the_way.iter().map(String::as_str));
        git(repo, &args, Access::Write)?;
    }
    match target {
        Target::Branch { name, remote } => refs::checkout_with(repo, name, *remote, true),
        Target::Commit(oid) => refs::checkout_commit_with(repo, oid, true),
    }
}

/// Stashes every uncommitted change (new files too with `include_untracked`), then switches. Returns the stash's
/// oid. If the switch still fails, that stash is popped back with --index and the switch's error is returned.
pub fn stash_and_switch(repo: &Path, target: &Target, message: &str, include_untracked: bool) -> GitResult<String> {
    stash::save(repo, message, include_untracked, &[])?;
    let oid = git(repo, &["rev-parse", "--verify", "stash@{0}"], Access::Read)?.text().trim().to_string();
    if let Err(e) = run_switch(repo, target) {
        return Err(match stash::pop_exact(repo, &oid) {
            Ok(()) => e,
            Err(back) => GitError::new(format!(
                "{}\nPutting your changes back failed too ({}). They are safe in the stash \"{message}\".",
                e.message, back.message
            )),
        });
    }
    Ok(oid)
}
