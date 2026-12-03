//! When git isn't installed.
//!
//! On macOS, /usr/bin/git is a stub until the Command Line Tools are installed: each run prints "No developer tools were
//! found" and opens the system's install window. After the first such failure git isn't run again until the tools are
//! there, so that window opens once, not on every action. On other systems a git that can't be started just says so.

use super::runner::GitError;
use std::sync::atomic::{AtomicBool, Ordering};

static STUB_SEEN: AtomicBool = AtomicBool::new(false);

#[cfg(target_os = "macos")]
const MESSAGE: &str = "Git isn't installed. macOS offers to install the Command Line Tools, which include git: choose Install in that window, then try again. If you closed it, run xcode-select --install in Terminal. If git is somewhere else, set it in Settings > Git.";
#[cfg(not(target_os = "macos"))]
const MESSAGE: &str = "Git isn't installed or isn't on PATH. Install Git from git-scm.com, or set where it is in Settings > Git.";

pub fn error() -> GitError {
    GitError::new(MESSAGE)
}

/// Whether this error says git isn't installed (so callers pass it on instead of wrapping it).
pub fn is_missing(e: &GitError) -> bool {
    e.message == MESSAGE
}

/// Before running git: refuses while the stub was seen and the tools still aren't installed.
pub fn check() -> Result<(), GitError> {
    if !STUB_SEEN.load(Ordering::Relaxed) {
        return Ok(());
    }
    if tools_installed() {
        STUB_SEEN.store(false, Ordering::Relaxed);
        return Ok(());
    }
    Err(error())
}

/// Called when the git path setting changes: the next call tries git again.
pub fn forget() {
    STUB_SEEN.store(false, Ordering::Relaxed);
}

/// A failure to start git: not found means not installed.
pub fn spawn_error(e: std::io::Error) -> GitError {
    if e.kind() == std::io::ErrorKind::NotFound {
        return error();
    }
    GitError::new(format!("Could not run git: {e}"))
}

/// git's error output when it came from the macOS stub. Remembers it, so the next calls don't open the window again.
pub fn from_output(stderr: &str) -> Option<GitError> {
    if !is_stub_output(stderr) {
        return None;
    }
    STUB_SEEN.store(true, Ordering::Relaxed);
    Some(error())
}

fn is_stub_output(stderr: &str) -> bool {
    stderr.contains("No developer tools were found") || stderr.contains("invalid active developer path")
}

/// Whether the active developer folder (Command Line Tools or Xcode) now has git. Asking xcode-select for the folder
/// doesn't open the install window; running the stub would.
#[cfg(target_os = "macos")]
fn tools_installed() -> bool {
    let out = std::process::Command::new("/usr/bin/xcode-select").arg("-p").stdin(std::process::Stdio::null()).output();
    let Ok(out) = out else { return false };
    if !out.status.success() {
        return false;
    }
    let dir = String::from_utf8_lossy(&out.stdout).trim().to_string();
    !dir.is_empty() && std::path::Path::new(&dir).join("usr/bin/git").exists()
}

#[cfg(not(target_os = "macos"))]
fn tools_installed() -> bool {
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stub_output_becomes_the_install_message() {
        let stub = "xcode-select: note: No developer tools were found, requesting install.\nIf developer tools are located at a non-default location on disk, use `sudo xcode-select --switch path/to/Xcode.app` to specify the Xcode that you wish to use for command line developer tools, and cancel the installation dialog.\nSee `man xcode-select` for more details.";
        let e = from_output(stub).expect("recognized");
        assert!(is_missing(&e));
        assert!(from_output("fatal: not a git repository (or any of the parent directories): .git").is_none());
        forget();
    }

    #[test]
    fn git_not_found_says_it_is_not_installed() {
        let e = spawn_error(std::io::Error::from(std::io::ErrorKind::NotFound));
        assert!(is_missing(&e));
        let other = spawn_error(std::io::Error::from(std::io::ErrorKind::PermissionDenied));
        assert!(!is_missing(&other) && other.message.starts_with("Could not run git"));
    }
}
