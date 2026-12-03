use super::runner::{git, Access, GitError, GitResult};
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RepoInfo {
    /// Top-level path of the working tree.
    pub root: String,
    /// Display name (folder name).
    pub name: String,
    /// Whether this is a linked working tree made with `git worktree add`.
    pub is_linked_worktree: bool,
}

/// Why a folder didn't open: git isn't installed, the folder has no repository, or git's own reason.
fn open_error(path: &Path, e: GitError) -> GitError {
    if super::missing::is_missing(&e) {
        return e;
    }
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| path.display().to_string());
    if e.message.contains("not a git repository") {
        return GitError::new(format!("{name} isn't a git repository. Open a folder that has one, or clone one."));
    }
    GitError::new(format!("Couldn't open {name}: {}", e.message))
}

/// Checks that the path is a git repository with a working tree and returns its top-level path.
pub fn open(path: &Path) -> GitResult<RepoInfo> {
    if !path.is_dir() {
        return Err(GitError::new(format!("Not a folder: {}", path.display())));
    }
    let out = git(
        path,
        &["rev-parse", "--show-toplevel", "--absolute-git-dir", "--git-common-dir"],
        Access::Read,
    )
    .map_err(|e| open_error(path, e))?;

    let text = out.text();
    let mut lines = text.lines();
    let root = lines.next().unwrap_or_default().trim().to_string();
    let git_dir = lines.next().unwrap_or_default().trim().to_string();
    let common = lines.next().unwrap_or_default().trim().to_string();
    if root.is_empty() {
        return Err(GitError::new("Bare repositories have no working tree and cannot be opened"));
    }

    // --git-common-dir may be relative, so resolve it against the path git ran in.
    let common_abs = {
        let p = PathBuf::from(&common);
        if p.is_absolute() { p } else { path.join(p) }
    };
    let is_linked_worktree = normalize(Path::new(&git_dir)) != normalize(&common_abs);

    let name = Path::new(&root)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| root.clone());

    Ok(RepoInfo { root, name, is_linked_worktree })
}

fn normalize(p: &Path) -> PathBuf {
    std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf())
}
