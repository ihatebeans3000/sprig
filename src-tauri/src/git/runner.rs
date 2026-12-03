//! git runner. Every git call goes through here.
//!
//! Rules:
//! - Arguments are always passed as an array. Never build shell strings.
//! - Callers put `--` before paths.
//! - `core.quotepath=off` so non-ASCII file names aren't escaped.
//! - `GIT_TERMINAL_PROMPT=0` so auth prompts never block.
//! - Read-only calls use `GIT_OPTIONAL_LOCKS=0` and don't take index.lock,
//!   since terminals and agents use the same repository at the same time.

use serde::Serialize;
use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use super::missing;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitError {
    pub message: String,
    pub code: Option<i32>,
}

impl GitError {
    pub fn new(message: impl Into<String>) -> Self {
        Self { message: message.into(), code: None }
    }
}

impl std::fmt::Display for GitError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for GitError {}

impl From<std::io::Error> for GitError {
    fn from(e: std::io::Error) -> Self {
        GitError::new(e.to_string())
    }
}

pub type GitResult<T> = Result<T, GitError>;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Access {
    /// Status, log, diff. Takes no optional locks.
    Read,
    /// Calls that change the repository, like stage and commit.
    Write,
}

#[derive(Debug)]
#[allow(dead_code)] // stderr and code are for a later phase (showing hook output, etc.).
pub struct GitOutput {
    pub stdout: Vec<u8>,
    pub stderr: String,
    pub code: Option<i32>,
}

impl GitOutput {
    pub fn text(&self) -> String {
        String::from_utf8_lossy(&self.stdout).into_owned()
    }
}

static GIT_PATH: std::sync::RwLock<String> = std::sync::RwLock::new(String::new());

/// git executable chosen in settings. Empty string means git from PATH.
pub fn set_git_program(path: &str) {
    if let Ok(mut p) = GIT_PATH.write() {
        *p = path.trim().to_string();
    }
    super::missing::forget();
}

/// git executable to use. Order: setting → `SPRIG_GIT` → git from PATH.
fn git_program() -> String {
    let configured = GIT_PATH.read().map(|p| p.clone()).unwrap_or_default();
    if !configured.is_empty() {
        return configured;
    }
    std::env::var("SPRIG_GIT").unwrap_or_else(|_| "git".to_string())
}

/// Common base for every git call: executable, working directory, shared -c options, prompts off, C locale, hidden console window (Windows).
/// The caller adds the subcommand, arguments and I/O wiring.
pub(crate) fn base_command(dir: &Path) -> Command {
    let mut cmd = Command::new(git_program());
    cmd.current_dir(dir)
        .arg("--no-pager")
        .args(["-c", "core.quotepath=off", "-c", "color.ui=false"])
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_PAGER", "cat");

    // Pin the C locale so messages always parse the same way (path bytes come through unchanged).
    #[cfg(not(windows))]
    cmd.env("LANG", "C").env("LC_ALL", "C");

    // Keep a console window from flashing on Windows.
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// Plain call; only exit code 0 counts as success.
pub fn git(repo: &Path, args: &[&str], access: Access) -> GitResult<GitOutput> {
    run(repo, args, access, None, &[0])
}

/// A writing call with extra environment variables (e.g. the editors a rebase must not open).
pub fn run_env(repo: &Path, args: &[&str], env: &[(&str, String)]) -> GitResult<GitOutput> {
    missing::check()?;
    let mut cmd = base_command(repo);
    cmd.args(args).envs(env.iter().map(|(k, v)| (*k, v.as_str()))).stdin(Stdio::null());
    let out = cmd.output().map_err(missing::spawn_error)?;
    let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
    if out.status.success() {
        return Ok(GitOutput { stdout: out.stdout, stderr, code: out.status.code() });
    }
    Err(failure(args, &out.stdout, stderr, out.status.code()))
}

/// Call with stdin and allowed exit codes.
pub fn run(
    repo: &Path,
    args: &[&str],
    access: Access,
    stdin: Option<&[u8]>,
    ok_codes: &[i32],
) -> GitResult<GitOutput> {
    missing::check()?;
    let mut cmd = base_command(repo);
    cmd.args(args)
        .stdin(if stdin.is_some() { Stdio::piped() } else { Stdio::null() })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    if access == Access::Read {
        cmd.env("GIT_OPTIONAL_LOCKS", "0");
    }

    let mut child = cmd.spawn().map_err(missing::spawn_error)?;

    if let Some(input) = stdin {
        if let Some(mut pipe) = child.stdin.take() {
            pipe.write_all(input)?;
        }
    }

    let out = child.wait_with_output()?;
    let code = out.status.code();
    let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();

    if code.is_some_and(|c| ok_codes.contains(&c)) {
        Ok(GitOutput { stdout: out.stdout, stderr, code })
    } else {
        Err(failure(args, &out.stdout, stderr, code))
    }
}

/// The error for a failed call: git isn't installed (the macOS stub answered), or git's own reason.
fn failure(args: &[&str], stdout: &[u8], stderr: String, code: Option<i32>) -> GitError {
    if let Some(e) = missing::from_output(&stderr) {
        return e;
    }
    GitError { message: failure_message(args, stdout, stderr, code), code }
}

/// Failure reason. If stderr is empty, uses stdout's CONFLICT lines (merge/cherry-pick conflict) or its last few lines.
fn failure_message(args: &[&str], stdout: &[u8], stderr: String, code: Option<i32>) -> String {
    if !stderr.is_empty() {
        return stderr;
    }
    let text = String::from_utf8_lossy(stdout);
    let conflicts: Vec<&str> = text.lines().filter(|l| l.starts_with("CONFLICT")).collect();
    if !conflicts.is_empty() {
        return format!("Stopped with conflicts. Resolve them, then continue.\n{}", conflicts.join("\n"));
    }
    let tail: Vec<&str> = text.lines().filter(|l| !l.trim().is_empty()).rev().take(4).collect();
    if !tail.is_empty() {
        return tail.into_iter().rev().collect::<Vec<_>>().join("\n");
    }
    let name = args.iter().find(|a| !a.starts_with('-') && !a.contains('=')).copied().unwrap_or("git");
    match code {
        Some(c) => format!("git {name} failed with exit code {c}."),
        None => format!("git {name} was stopped before it finished."),
    }
}
