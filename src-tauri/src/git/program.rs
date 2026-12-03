//! Which git to run. In order: the path set in Settings, SPRIG_GIT, git on PATH, then where installers put it.
//! None of them means the machine has no git, and the app asks for one before anything else.
//!
//! On macOS /usr/bin/git counts only when the developer tools are installed: without them it is a stub that opens the
//! system's install window, so it isn't run at all.

use super::missing;
use super::runner::GitResult;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::RwLock;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Source {
    Settings,
    Env,
    Path,
    /// Where an installer puts git (Homebrew, Git for Windows), for git installed after the app started.
    Known,
    None,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Choice {
    pub source: Source,
    pub program: PathBuf,
}

/// What this machine has, gathered by `probe` (or written by hand in tests).
#[derive(Debug, Default)]
pub struct Probe {
    pub configured: String,
    pub env: Option<String>,
    pub on_path: Option<PathBuf>,
    /// Whether the macOS developer tools have git (only asked when PATH's git is /usr/bin/git).
    pub apple_tools: bool,
    pub known: Option<PathBuf>,
}

const APPLE_STUB: &str = "/usr/bin/git";

pub fn choose(p: &Probe) -> Choice {
    let pick = |source, program: PathBuf| Choice { source, program };
    if !p.configured.trim().is_empty() {
        return pick(Source::Settings, PathBuf::from(p.configured.trim()));
    }
    if let Some(env) = p.env.as_deref().filter(|e| !e.trim().is_empty()) {
        return pick(Source::Env, PathBuf::from(env.trim()));
    }
    if let Some(found) = p.on_path.as_ref().filter(|f| p.apple_tools || !is_apple_stub(f)) {
        return pick(Source::Path, found.clone());
    }
    match &p.known {
        Some(found) => pick(Source::Known, found.clone()),
        None => pick(Source::None, PathBuf::new()),
    }
}

fn is_apple_stub(path: &Path) -> bool {
    cfg!(target_os = "macos") && path == Path::new(APPLE_STUB)
}

static CONFIGURED: RwLock<String> = RwLock::new(String::new());
static CURRENT: RwLock<Option<Choice>> = RwLock::new(None);

/// The git path setting changed (or the app started): remember it and look again.
pub fn configure(git_path: &str) {
    if let Ok(mut c) = CONFIGURED.write() {
        *c = git_path.trim().to_string();
    }
    missing::forget();
    refresh();
}

/// Looks at the machine again (after the developer tools were installed, say) and keeps the result.
pub fn refresh() -> Choice {
    let choice = choose(&probe());
    if let Ok(mut current) = CURRENT.write() {
        *current = Some(choice.clone());
    }
    choice
}

pub fn current() -> Choice {
    let known = CURRENT.read().ok().and_then(|c| c.clone());
    known.unwrap_or_else(refresh)
}

fn probe() -> Probe {
    let configured = CONFIGURED.read().map(|c| c.clone()).unwrap_or_default();
    let on_path = find_on_path();
    let apple_tools = on_path.as_deref().is_some_and(is_apple_stub) && missing::tools_installed();
    let known = known_places().into_iter().find(|p| p.is_file());
    Probe { configured, env: std::env::var("SPRIG_GIT").ok(), on_path, apple_tools, known }
}

fn find_on_path() -> Option<PathBuf> {
    let name = if cfg!(windows) { "git.exe" } else { "git" };
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path).map(|dir| dir.join(name)).find(|p| p.is_file())
}

/// Where installers put git. Apps opened from Finder don't get the shell's PATH (Homebrew), and a running Windows app
/// keeps the PATH it started with, so git installed meanwhile is found here (Git for Windows, for all users or one).
fn known_places() -> Vec<PathBuf> {
    if cfg!(target_os = "macos") {
        return vec![PathBuf::from("/opt/homebrew/bin/git"), PathBuf::from("/usr/local/bin/git")];
    }
    if cfg!(windows) {
        let under = |var: &str, rest: &str| std::env::var_os(var).map(|dir| PathBuf::from(dir).join(rest));
        return [under("ProgramFiles", r"Git\cmd\git.exe"), under("LOCALAPPDATA", r"Programs\Git\cmd\git.exe")].into_iter().flatten().collect();
    }
    Vec::new()
}

/// A command for the chosen git, or the not-installed error.
pub fn command() -> GitResult<Command> {
    let choice = current();
    if choice.source == Source::None {
        return Err(missing::error());
    }
    Ok(Command::new(&choice.program))
}

#[cfg(test)]
#[path = "program_tests.rs"]
mod tests;
