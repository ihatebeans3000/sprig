//! Opening a file's change in the external diff tool the user set up in git (diff.guitool, else diff.tool), the way
//! `git difftool` does. The tool runs on its own; Sprig doesn't wait for it to close.

use super::runner::{base_command, git, Access, GitError, GitResult};
use std::path::Path;
use std::process::Stdio;

fn configured(repo: &Path) -> Option<String> {
    ["diff.guitool", "diff.tool"].iter().find_map(|key| {
        git(repo, &["config", "--get", key], Access::Read).ok().map(|o| o.text().trim().to_string()).filter(|v| !v.is_empty())
    })
}

/// staged: the staged change (against HEAD); otherwise the working tree's (against the index).
pub fn open(repo: &Path, path: &str, staged: bool) -> GitResult<()> {
    if path.trim().is_empty() || path.starts_with('-') {
        return Err(GitError::new(format!("Not a file: {path}")));
    }
    let tool = configured(repo).ok_or_else(|| {
        GitError::new("No external diff tool is set in git. Set one, for example: git config --global diff.tool opendiff (FileMerge on macOS).")
    })?;
    let mut cmd = base_command(repo)?;
    cmd.args(["difftool", "--no-prompt", "--tool", &tool]);
    if staged {
        cmd.arg("--cached");
    }
    cmd.args(["--", path]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    cmd.spawn().map(|_| ()).map_err(|e| GitError::new(format!("Couldn't start the diff tool: {e}")))
}

#[cfg(test)]
mod tests {
    use super::open;
    use crate::git::runner::{git, Access};
    use tempfile::TempDir;

    #[test]
    fn says_how_to_set_a_tool_when_none_is_set() {
        let tmp = TempDir::new().unwrap();
        let d = tmp.path();
        git(d, &["init", "-q"], Access::Write).unwrap();
        // Only this repository's config, so the test machine's own diff tool doesn't count.
        let err = std::process::Command::new("git").current_dir(d).args(["config", "--get", "diff.tool"])
            .env("GIT_CONFIG_GLOBAL", "/dev/null").env("GIT_CONFIG_NOSYSTEM", "1").output().unwrap();
        if err.status.success() {
            return;
        }
        unsafe {
            std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
            std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
        }
        let e = open(d, "a.txt", false).unwrap_err();
        assert!(e.message.contains("git config --global diff.tool"), "{}", e.message);
        assert!(open(d, "--output=x", false).is_err());
    }
}
