//! What a batch of file changes means for the open repository, so the app reloads only what it has to:
//! - nothing for ignored files (build output, worktrees kept inside the folder), for other worktrees' own files in
//!   .git/worktrees, and for what this app's own git calls just changed in .git;
//! - the status for working files and the index;
//! - everything for refs, HEAD, config and the like.
//! A linked worktree's HEAD and index live outside its folder, so there any change that counts reloads everything.

use crate::git::runner::{run, Access};
use serde::Serialize;
use std::collections::{BTreeSet, HashSet};
use std::path::{Component, Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Scope {
    None,
    Status,
    All,
}

/// A changed path inside .git (parts after .git): what it changes in what the app shows.
fn git_scope(parts: &[String]) -> Scope {
    let p: Vec<&str> = parts.iter().map(String::as_str).collect();
    let last = p.last().copied().unwrap_or("");
    if last.ends_with(".lock") || p.iter().any(|c| c.contains("fsmonitor")) {
        return Scope::None;
    }
    match p.as_slice() {
        ["objects", ..] | ["logs", ..] | ["FETCH_HEAD"] | ["COMMIT_EDITMSG"] => Scope::None,
        ["index"] => Scope::Status,
        // Another worktree's files: only which commit or branch it is on (and it appearing or going) is shown here.
        ["worktrees"] | ["worktrees", _] | ["worktrees", _, "HEAD" | "locked"] => Scope::All,
        ["worktrees", ..] => Scope::None,
        _ => Scope::All,
    }
}

/// The working files that aren't ignored (`git check-ignore`, which knows tracked files aren't). On any error, all count.
fn unignored(repo: &Path, paths: &BTreeSet<String>) -> bool {
    if paths.is_empty() {
        return false;
    }
    let input: String = paths.iter().map(|p| format!("{p}\0")).collect();
    let Ok(out) = run(repo, &["check-ignore", "--stdin", "-z"], Access::Read, Some(input.as_bytes()), &[0, 1]) else {
        return true;
    };
    let text = out.text();
    let ignored: HashSet<&str> = text.split('\0').filter(|s| !s.is_empty()).collect();
    paths.iter().any(|p| !ignored.contains(p.as_str()))
}

pub struct Watched {
    pub root: PathBuf,
    /// The root as given and as the file system names it (/tmp vs /private/tmp on macOS).
    prefixes: Vec<PathBuf>,
    linked: bool,
}

impl Watched {
    pub fn new(root: PathBuf) -> Self {
        let mut prefixes = vec![root.clone()];
        if let Ok(real) = root.canonicalize() {
            if real != root {
                prefixes.push(real);
            }
        }
        let linked = root.join(".git").is_file();
        Self { root, prefixes, linked }
    }

    /// The path's parts under the root (forward slashes when joined), or None for a path outside it.
    fn parts(&self, path: &Path) -> Option<Vec<String>> {
        let rel = self.prefixes.iter().find_map(|r| path.strip_prefix(r).ok())?;
        Some(rel.components().filter_map(|c| match c {
            Component::Normal(s) => Some(s.to_string_lossy().into_owned()),
            _ => None,
        }).collect())
    }

    /// own_write: this app's git call just ran here, so what changed in .git is already being reloaded.
    pub fn scope(&self, paths: &[PathBuf], own_write: bool) -> Scope {
        let (mut scope, mut work) = (Scope::None, BTreeSet::new());
        for path in paths {
            match self.parts(path) {
                Some(p) if p.first().is_some_and(|c| c == ".git") => {
                    if !own_write {
                        scope = scope.max(git_scope(&p[1..]));
                    }
                }
                Some(p) if !p.is_empty() => { work.insert(p.join("/")); }
                _ => scope = scope.max(Scope::Status), // the root itself or somewhere unexpected: read the status
            }
        }
        if scope < Scope::Status && unignored(&self.root, &work) {
            scope = Scope::Status;
        }
        if self.linked && scope > Scope::None { Scope::All } else { scope }
    }
}
