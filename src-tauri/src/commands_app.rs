//! App-level commands: settings, accounts, file watch, opening files.

use crate::commands::{blocking, config_dir, home_dir};
use crate::git::{self, GitError, GitResult};
use crate::settings::{self, Account, Settings};
use crate::watcher::{self, WatchState};
use std::path::{Path, PathBuf};
use tauri::{Runtime, State};
use tauri_plugin_opener::OpenerExt;

#[tauri::command]
pub async fn get_settings<R: Runtime>(app: tauri::AppHandle<R>) -> GitResult<Settings> {
    Ok(settings::load(&config_dir(&app)?))
}

/// Saves and applies right away (git path).
#[tauri::command]
pub async fn save_settings<R: Runtime>(app: tauri::AppHandle<R>, settings: Settings) -> GitResult<Settings> {
    settings::save(&config_dir(&app)?, &settings)?;
    git::program::configure(&settings.git_path, settings.use_bundled_git);
    Ok(settings)
}

/// Applies the saved git choice and window blur at startup. The included git sits in the app's resource folder
/// (SPRIG_BUNDLED_GIT points at another copy, for a dev build).
pub fn apply_saved_settings<R: Runtime>(app: &tauri::AppHandle<R>) {
    use tauri::Manager;
    let bundled = std::env::var_os("SPRIG_BUNDLED_GIT").map(PathBuf::from).or_else(|| app.path().resource_dir().ok().map(|r| r.join("git")));
    if let Some(root) = bundled {
        git::program::set_bundled_root(root);
    }
    if let Ok(dir) = config_dir(app) {
        let saved = settings::load(&dir);
        git::program::configure(&saved.git_path, saved.use_bundled_git);
        if let Some(window) = app.get_webview_window("main") {
            crate::blur::apply(&window, saved.blur_radius);
        }
    }
}

/// Which git Sprig runs and its version, looked up again (the developer tools may have been installed meanwhile).
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitInfo {
    source: git::program::Source,
    path: Option<String>,
    version: Option<String>,
    error: Option<String>,
    /// This build carries a git of its own that the user can choose.
    bundled_available: bool,
    /// macOS without the developer tools: Apple's installer can be opened.
    can_install_tools: bool,
}

#[tauri::command]
pub async fn git_info() -> GitResult<GitInfo> {
    blocking(|| {
        let choice = git::program::refresh();
        let found = choice.source != git::program::Source::None;
        let version = git::runner::git(&home_dir(), &["--version"], git::runner::Access::Read).map(|o| o.text().trim().to_string());
        Ok(GitInfo {
            source: choice.source,
            path: found.then(|| choice.program.display().to_string()),
            error: version.as_ref().err().map(|e| e.message.clone()),
            version: version.ok(),
            bundled_available: git::program::has_bundled(),
            can_install_tools: cfg!(target_os = "macos") && !git::missing::tools_installed(),
        })
    })
    .await
}

/// Opens Apple's installer for the Command Line Tools (which include git). It finishes in its own window.
#[tauri::command]
pub async fn install_command_line_tools() -> GitResult<()> {
    if !cfg!(target_os = "macos") {
        return Err(GitError::new("The Command Line Tools are for macOS."));
    }
    let out = std::process::Command::new("/usr/bin/xcode-select").arg("--install").stdin(std::process::Stdio::null()).output()?;
    let said = String::from_utf8_lossy(&out.stderr).trim().to_string();
    if out.status.success() || said.contains("install requested") {
        return Ok(());
    }
    Err(GitError::new(if said.is_empty() { "The installer didn't open.".to_string() } else { said }))
}

#[tauri::command]
pub async fn list_accounts<R: Runtime>(app: tauri::AppHandle<R>) -> GitResult<Vec<Account>> {
    Ok(settings::load_accounts(&config_dir(&app)?))
}

/// Stores the token in the git credential helper; the app keeps only host and username.
#[tauri::command]
pub async fn add_account<R: Runtime>(app: tauri::AppHandle<R>, account: Account, token: String) -> GitResult<Vec<Account>> {
    let host = normalize_host(&account.host)?;
    let (h, u) = (host.clone(), account.username.trim().to_string());
    if u.is_empty() {
        return Err(GitError::new("Enter a username."));
    }
    // An empty token keeps using the token git already uses for this host (keychain).
    blocking(move || match token.trim() {
        "" if git::config::stored_token(&home_dir(), &h).is_some() => Ok(()),
        "" => Err(GitError::new("Git has no token for this host yet. Enter a token.")),
        t => git::config::save_credential(&home_dir(), &h, &u, t),
    })
    .await?;
    let dir = config_dir(&app)?;
    let mut list = settings::load_accounts(&dir);
    list.retain(|a| !(a.host == host && a.username == account.username.trim()));
    list.push(Account { provider: account.provider, host, username: account.username.trim().to_string() });
    settings::save_accounts(&dir, &list)?;
    Ok(list)
}

#[tauri::command]
pub async fn remove_account<R: Runtime>(app: tauri::AppHandle<R>, host: String, username: String) -> GitResult<Vec<Account>> {
    let (h, u) = (host.clone(), username.clone());
    blocking(move || git::config::remove_credential(&home_dir(), &h, &u)).await?;
    let dir = config_dir(&app)?;
    let mut list = settings::load_accounts(&dir);
    list.retain(|a| !(a.host == host && a.username == username));
    settings::save_accounts(&dir, &list)?;
    Ok(list)
}

/// "https://gitlab.example.com/" → "gitlab.example.com"
fn normalize_host(input: &str) -> GitResult<String> {
    let h = input.trim().trim_start_matches("https://").trim_start_matches("http://");
    let h = h.split('/').next().unwrap_or("").to_string();
    if h.is_empty() || h.contains(char::is_whitespace) {
        return Err(GitError::new("Enter a host like github.com or gitlab.example.com."));
    }
    Ok(h)
}

#[tauri::command]
pub fn watch_repo<R: Runtime>(app: tauri::AppHandle<R>, state: State<'_, WatchState>, repo: String) -> GitResult<()> {
    watcher::watch(app, &state, PathBuf::from(repo)).map_err(GitError::new)
}

#[tauri::command]
pub fn unwatch_repo(state: State<'_, WatchState>) {
    watcher::stop(&state);
}

/// Opens a file in the repository. With the editor command from settings if set, otherwise the OS default app.
#[tauri::command]
pub async fn open_file<R: Runtime>(app: tauri::AppHandle<R>, repo: String, path: String, editor: String) -> GitResult<()> {
    let full = Path::new(&repo).join(&path);
    if !full.starts_with(&repo) || path.contains("..") {
        return Err(GitError::new("That file is outside the repository."));
    }
    if editor.trim().is_empty() {
        return app.opener().open_path(full.to_string_lossy(), None::<&str>).map_err(|e| GitError::new(e.to_string()));
    }
    std::process::Command::new(editor.trim())
        .arg(&full)
        .spawn()
        .map(|_| ())
        .map_err(|e| GitError::new(format!("Could not start {}: {e}", editor.trim())))
}

#[tauri::command]
pub async fn reveal_file<R: Runtime>(app: tauri::AppHandle<R>, repo: String, path: String) -> GitResult<()> {
    let full = Path::new(&repo).join(&path);
    app.opener().reveal_item_in_dir(full).map_err(|e| GitError::new(e.to_string()))
}

/// Asks the service with the token (empty: the one git stored) to confirm username and avatar. Saves nothing.
#[tauri::command]
pub async fn verify_account(account: Account, token: String) -> GitResult<crate::accounts_api::Profile> {
    let host = normalize_host(&account.host)?;
    blocking(move || crate::accounts_api::verify(&home_dir(), &account.provider, &host, account.username.trim(), &token)).await
}

/// Repositories this account can clone (most recently updated first). Uses the token git stored.
#[tauri::command]
pub async fn list_account_repos(account: Account) -> GitResult<Vec<crate::account_repos::HostedRepo>> {
    let host = normalize_host(&account.host)?;
    blocking(move || crate::account_repos::list(&home_dir(), &account.provider, &host, account.username.trim())).await
}

/// Windows 11: puts Acrylic (see-through, blurred) or Mica (tinted by the desktop) behind the window, or nothing
/// ("solid"). Returns whether a backdrop is now on, so the page turns transparent only when something is behind it
/// (on Windows 10 and elsewhere it stays opaque).
#[tauri::command]
pub fn set_window_backdrop<R: Runtime>(window: tauri::WebviewWindow<R>, backdrop: String) -> bool {
    use tauri::window::{Effect, EffectsBuilder};
    if !cfg!(windows) {
        return false;
    }
    let effect = match backdrop.as_str() {
        "acrylic" => Some(Effect::Acrylic),
        "mica" => Some(Effect::Mica),
        _ => None,
    };
    match effect.filter(|_| is_windows_11()) {
        Some(effect) => window.set_effects(EffectsBuilder::new().effect(effect).build()).is_ok(),
        None => {
            let _ = window.set_effects(None);
            false
        }
    }
}

fn is_windows_11() -> bool {
    #[cfg(windows)]
    return windows_version::OsVersion::current().build >= 22000;
    #[cfg(not(windows))]
    false
}

/// Changes the blur radius behind the window (settings preview, after saving). false if this macOS can't change it.
#[tauri::command]
pub fn set_window_blur<R: Runtime>(window: tauri::WebviewWindow<R>, radius: u32) -> bool {
    crate::blur::apply(&window, radius)
}

/// Developer apps installed here that can open the repository (with their icons).
#[tauri::command]
pub async fn list_launchers<R: Runtime>(app: tauri::AppHandle<R>) -> GitResult<Vec<crate::launch::Launcher>> {
    let home = home_dir();
    let cache = config_dir(&app)?.join("launcher-icons");
    blocking(move || Ok(crate::launch::list(&home, &cache))).await
}

/// Opens the repository folder in that app.
#[tauri::command]
pub async fn open_with(repo: String, id: String) -> GitResult<()> {
    let home = home_dir();
    blocking(move || crate::launch::open(&home, &id, Path::new(&repo))).await
}
