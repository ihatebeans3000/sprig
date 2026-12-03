//! Which git to run. In order: the path set in Settings, SPRIG_GIT, git on PATH, Homebrew's, then the git included
//! with Sprig once the user said to use it. A Mac that has git keeps using the same one as before.
//!
//! On macOS /usr/bin/git counts only when the developer tools are installed: without them it is a stub that opens the
//! system's install window, so it isn't run at all. The included git needs its folders named in the environment.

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
    Homebrew,
    Bundled,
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
    pub homebrew: Option<PathBuf>,
    /// The included git's folder, when this build has one.
    pub bundled: Option<PathBuf>,
    pub use_bundled: bool,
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
    if let Some(brew) = &p.homebrew {
        return pick(Source::Homebrew, brew.clone());
    }
    match (&p.bundled, p.use_bundled) {
        (Some(root), true) => pick(Source::Bundled, root.join("bin/git")),
        _ => pick(Source::None, PathBuf::new()),
    }
}

fn is_apple_stub(path: &Path) -> bool {
    cfg!(target_os = "macos") && path == Path::new(APPLE_STUB)
}

struct Config {
    configured: String,
    use_bundled: bool,
    bundled_root: Option<PathBuf>,
}

static CONFIG: RwLock<Config> = RwLock::new(Config { configured: String::new(), use_bundled: false, bundled_root: None });
static CURRENT: RwLock<Option<Choice>> = RwLock::new(None);

/// Settings changed (or the app started): remember them and look again.
pub fn configure(git_path: &str, use_bundled: bool) {
    if let Ok(mut c) = CONFIG.write() {
        c.configured = git_path.trim().to_string();
        c.use_bundled = use_bundled;
    }
    missing::forget();
    refresh();
}

/// Where this build keeps the included git (the app's resource folder). Ignored when it has no bin/git there.
pub fn set_bundled_root(root: PathBuf) {
    if let Ok(mut c) = CONFIG.write() {
        c.bundled_root = Some(root).filter(|r| r.join("bin/git").is_file());
    }
}

/// Whether this build carries a git of its own.
pub fn has_bundled() -> bool {
    CONFIG.read().map(|c| c.bundled_root.is_some()).unwrap_or(false)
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
    let (configured, use_bundled, bundled) = CONFIG
        .read()
        .map(|c| (c.configured.clone(), c.use_bundled, c.bundled_root.clone()))
        .unwrap_or_default();
    let on_path = find_on_path();
    let apple_tools = on_path.as_deref().is_some_and(is_apple_stub) && missing::tools_installed();
    let homebrew = homebrew_git();
    Probe { configured, env: std::env::var("SPRIG_GIT").ok(), on_path, apple_tools, homebrew, bundled, use_bundled }
}

fn find_on_path() -> Option<PathBuf> {
    let name = if cfg!(windows) { "git.exe" } else { "git" };
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path).map(|dir| dir.join(name)).find(|p| p.is_file())
}

/// Apps opened from Finder don't get the shell's PATH, so Homebrew's git is looked for where Homebrew puts it.
fn homebrew_git() -> Option<PathBuf> {
    if !cfg!(target_os = "macos") {
        return None;
    }
    ["/opt/homebrew/bin/git", "/usr/local/bin/git"].iter().map(PathBuf::from).find(|p| p.is_file())
}

/// A command for the chosen git, or the not-installed error. The included git is told where its parts are.
pub fn command() -> GitResult<Command> {
    let choice = current();
    if choice.source == Source::None {
        return Err(missing::error());
    }
    let mut cmd = Command::new(&choice.program);
    if choice.source == Source::Bundled {
        if let Some(root) = choice.program.parent().and_then(Path::parent) {
            cmd.env("GIT_EXEC_PATH", root.join("libexec/git-core"))
                .env("GIT_CONFIG_SYSTEM", root.join("etc/gitconfig"))
                .env("GIT_TEMPLATE_DIR", root.join("share/git-core/templates"));
        }
    }
    Ok(cmd)
}

#[cfg(test)]
#[path = "program_tests.rs"]
mod tests;
