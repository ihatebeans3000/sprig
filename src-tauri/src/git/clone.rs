//! Repository clone (git clone). Reads the progress git writes to stderr (overwriting the same line with \r) and passes it on as phase and percentage.
//! Only one runs at a time. Cancelling sends git a termination signal and deletes the folder if this clone created it
//! (a pre-existing empty folder is left alone).

use super::missing;
use super::runner::{base_command, GitError, GitResult};
use serde::Serialize;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CloneProgress {
    /// Phase name such as "Receiving objects". None for lines without a percentage.
    pub phase: Option<String>,
    pub percent: Option<u8>,
    /// Original line (leading "remote: " stripped).
    pub line: String,
}

/// The running clone (git process id) and the cancel flag. Kept once in app state.
#[derive(Default, Clone)]
pub struct CloneControl {
    pid: Arc<Mutex<Option<u32>>>,
    cancelled: Arc<AtomicBool>,
}

impl CloneControl {
    fn begin(&self, pid: u32) {
        self.cancelled.store(false, Ordering::SeqCst);
        if let Ok(mut slot) = self.pid.lock() {
            *slot = Some(pid);
        }
    }

    fn end(&self) -> bool {
        if let Ok(mut slot) = self.pid.lock() {
            *slot = None;
        }
        self.cancelled.swap(false, Ordering::SeqCst)
    }

    pub fn is_busy(&self) -> bool {
        self.pid.lock().map(|p| p.is_some()).unwrap_or(false)
    }

    /// Stops the running clone. false if none is running.
    pub fn cancel(&self) -> bool {
        let Some(pid) = self.pid.lock().ok().and_then(|p| *p) else { return false };
        self.cancelled.store(true, Ordering::SeqCst);
        stop_process(pid);
        true
    }
}

/// Termination signal. On SIGTERM git cleans up the folder it was creating. Windows kills forcibly, so we delete the leftover folder.
fn stop_process(pid: u32) {
    #[cfg(not(windows))]
    let _ = std::process::Command::new("kill").args(["-TERM", &pid.to_string()]).status();
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .creation_flags(0x0800_0000)
            .status();
    }
}

/// URL to clone from. Rejects empty values, whitespace, newlines and values starting with '-' (so they aren't read as options).
fn check_url(url: &str) -> GitResult<()> {
    if url.is_empty() || url.starts_with('-') || url.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err(GitError::new("Enter the repository address, like https://github.com/owner/repo.git or git@github.com:owner/repo.git."));
    }
    Ok(())
}

/// Folder to clone into (parent folder + name). The parent must exist, and no file or non-empty folder with that name may be there.
pub fn target_dir(parent: &str, name: &str) -> GitResult<PathBuf> {
    let name = name.trim();
    let bad_name = name.is_empty() || name == "." || name == ".." || name.contains(['/', '\\', ':']);
    if bad_name {
        return Err(GitError::new("Enter a folder name without slashes."));
    }
    let parent = Path::new(parent.trim());
    if !parent.is_absolute() || !parent.is_dir() {
        return Err(GitError::new("Choose an existing folder to clone into."));
    }
    let target = parent.join(name);
    let is_free = !target.exists() || (target.is_dir() && target.read_dir().map(|mut d| d.next().is_none()).unwrap_or(false));
    if !is_free {
        return Err(GitError::new(format!("{name} already exists in {}. Choose another folder name.", parent.display())));
    }
    Ok(target)
}

/// "Receiving objects:  45% (450/1000), 1.20 MiB | 2.30 MiB/s" → phase "Receiving objects", 45.
pub fn parse_progress(raw: &str) -> CloneProgress {
    let line = raw.trim().strip_prefix("remote: ").unwrap_or(raw.trim()).trim().to_string();
    let parsed = line.split_once(": ").and_then(|(phase, rest)| {
        let digits: String = rest.trim_start().chars().take_while(|c| c.is_ascii_digit()).collect();
        let is_percent = rest.trim_start()[digits.len()..].starts_with('%');
        (is_percent && !digits.is_empty()).then(|| (phase.to_string(), digits.parse::<u8>().unwrap_or(0).min(100)))
    });
    let (phase, percent) = parsed.map_or((None, None), |(p, n)| (Some(p), Some(n)));
    CloneProgress { phase, percent, line }
}

/// Reads stderr to the end, calling on_line per line (both \r and \n end a line). Returns the last few lines without a percentage (the failure reason).
fn read_lines(mut err: impl Read, on_line: &mut impl FnMut(CloneProgress)) -> Vec<String> {
    let (mut buf, mut pending, mut tail) = ([0u8; 4096], Vec::<u8>::new(), Vec::<String>::new());
    while let Ok(n) = err.read(&mut buf) {
        if n == 0 {
            break;
        }
        for &b in &buf[..n] {
            if b != b'\r' && b != b'\n' {
                pending.push(b);
                continue;
            }
            let text = String::from_utf8_lossy(&pending).into_owned();
            pending.clear();
            if text.trim().is_empty() {
                continue;
            }
            let progress = parse_progress(&text);
            if progress.percent.is_none() {
                tail.push(progress.line.clone());
            }
            on_line(progress);
        }
    }
    if !pending.is_empty() {
        tail.push(String::from_utf8_lossy(&pending).trim().to_string());
    }
    tail
}

/// Failure reason. For login and SSH key problems, also says what to do.
fn failure_message(tail: &[String]) -> String {
    let all = tail.join("\n");
    if ["could not read Username", "terminal prompts disabled", "Authentication failed", "Invalid username or password"].iter().any(|s| all.contains(s)) {
        return "Couldn't sign in to this server. Add an account for it in Settings > Accounts, or use an SSH address.".into();
    }
    if all.contains("Host key verification failed") {
        return "SSH doesn't trust this server yet. Connect to it once from Terminal to accept its key, then try again.".into();
    }
    if all.contains("Permission denied (publickey") {
        return "The server didn't accept your SSH key. Add your key to your account on that server, or use an HTTPS address.".into();
    }
    let reasons: Vec<&String> = tail.iter().filter(|l| l.starts_with("fatal:") || l.starts_with("error:")).collect();
    if reasons.is_empty() {
        return tail.last().cloned().unwrap_or_else(|| "git clone failed.".into());
    }
    reasons.iter().map(|l| l.as_str()).collect::<Vec<_>>().join("\n")
}

/// Clones url into target. Calls on_progress per progress line. On failure or cancel, deletes the folder this call created.
pub fn clone(control: &CloneControl, url: &str, target: &Path, submodules: bool, mut on_progress: impl FnMut(CloneProgress)) -> GitResult<()> {
    check_url(url)?;
    if control.is_busy() {
        return Err(GitError::new("Another clone is still running."));
    }
    let existed = target.exists();
    let parent = target.parent().ok_or_else(|| GitError::new("Choose an existing folder to clone into."))?;
    missing::check()?;
    let mut cmd = base_command(parent);
    cmd.args(["clone", "--progress"]);
    if submodules {
        cmd.arg("--recurse-submodules");
    }
    cmd.arg("--").arg(url).arg(target).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(missing::spawn_error)?;
    control.begin(child.id());
    let tail = child.stderr.take().map(|err| read_lines(err, &mut on_progress)).unwrap_or_default();
    let status = child.wait();
    let was_cancelled = control.end();
    if status.as_ref().is_ok_and(|s| s.success()) {
        return Ok(());
    }
    if !existed && target.exists() {
        let _ = std::fs::remove_dir_all(target);
    }
    if was_cancelled {
        return Err(GitError::new("Clone cancelled."));
    }
    Err(missing::from_output(&tail.join("\n")).unwrap_or_else(|| GitError::new(failure_message(&tail))))
}
