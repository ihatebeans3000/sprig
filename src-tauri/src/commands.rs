//! Read commands. Every git call runs on a blocking worker thread so the window (main thread) never freezes.

use crate::git::{
    self, branch::Branch, config::Identity, diff::{DiffOptions, DiffSource, FileDiff}, log::Commit,
    refs::Tag, remote::Remote, repo::RepoInfo, stash::StashEntry, status::{FileChange, Status}, GitError, GitResult,
};
use crate::recent;
use std::path::{Path, PathBuf};
use tauri::{Manager, Runtime};

pub async fn blocking<T, F>(f: F) -> GitResult<T>
where
    T: Send + 'static,
    F: FnOnce() -> GitResult<T> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| GitError::new(format!("Background task failed: {e}")))?
}

pub fn config_dir<R: Runtime>(app: &tauri::AppHandle<R>) -> GitResult<PathBuf> {
    app.path()
        .app_config_dir()
        .map_err(|e| GitError::new(format!("Could not find the settings folder: {e}")))
}

#[tauri::command]
pub async fn open_repo<R: Runtime>(app: tauri::AppHandle<R>, path: String) -> GitResult<RepoInfo> {
    let info = blocking(move || git::repo::open(Path::new(&path))).await?;
    recent::touch(&config_dir(&app)?, &info.root)?;
    Ok(info)
}

#[tauri::command]
pub async fn recent_repos<R: Runtime>(app: tauri::AppHandle<R>) -> GitResult<Vec<String>> {
    Ok(recent::load(&config_dir(&app)?))
}

/// Of these registered repositories, the ones whose folder is gone or no longer holds a repository (deleted, moved, on a
/// drive that isn't connected). Only checks for the folder and its .git, so it's cheap enough for every list.
#[tauri::command]
pub async fn missing_repos(paths: Vec<String>) -> GitResult<Vec<String>> {
    Ok(paths.into_iter().filter(|p| !Path::new(p).join(".git").exists()).collect())
}

#[tauri::command]
pub async fn forget_repo<R: Runtime>(app: tauri::AppHandle<R>, path: String) -> GitResult<Vec<String>> {
    recent::forget(&config_dir(&app)?, &path)
}

#[tauri::command]
pub async fn status(repo: String) -> GitResult<Status> {
    blocking(move || git::status::read(Path::new(&repo))).await
}

#[tauri::command]
pub async fn diff_file(
    repo: String,
    path: String,
    orig_path: Option<String>,
    source: DiffSource,
    options: Option<DiffOptions>,
) -> GitResult<FileDiff> {
    let opts = options.unwrap_or_default();
    blocking(move || git::diff::read_with(Path::new(&repo), &path, orig_path.as_deref(), source, opts)).await
}

#[tauri::command]
pub async fn log(
    repo: String,
    skip: u32,
    limit: u32,
    all: bool,
    rev: Option<String>,
    path: Option<String>,
    hidden: Option<Vec<String>>,
    topo: Option<bool>,
) -> GitResult<Vec<Commit>> {
    blocking(move || {
        let hidden = hidden.unwrap_or_default();
        git::log::read_hiding(Path::new(&repo), skip, limit.min(1000), all, rev.as_deref(), path.as_deref(), &hidden, topo.unwrap_or(false))
    })
    .await
}

#[tauri::command]
pub async fn branches(repo: String) -> GitResult<Vec<Branch>> {
    blocking(move || git::branch::read(Path::new(&repo))).await
}

#[tauri::command]
pub async fn commit_files(repo: String, oid: String) -> GitResult<Vec<FileChange>> {
    blocking(move || git::show::files(Path::new(&repo), &oid)).await
}

#[tauri::command]
pub async fn commit_diff(
    repo: String,
    oid: String,
    path: String,
    orig_path: Option<String>,
    options: Option<DiffOptions>,
) -> GitResult<FileDiff> {
    let opts = options.unwrap_or_default();
    blocking(move || git::show::file_diff(Path::new(&repo), &oid, &path, orig_path.as_deref(), opts)).await
}

#[tauri::command]
pub async fn commit_message(repo: String, oid: String) -> GitResult<String> {
    blocking(move || git::show::message(Path::new(&repo), &oid)).await
}

/// The message git prepared after a squash merge, or a merge, revert or cherry-pick that stopped before committing.
#[tauri::command]
pub async fn prepared_message(repo: String) -> GitResult<Option<String>> {
    blocking(move || git::ops::prepared_message(Path::new(&repo))).await
}

#[tauri::command]
pub async fn remotes(repo: String) -> GitResult<Vec<Remote>> {
    blocking(move || git::remote::list(Path::new(&repo))).await
}

#[tauri::command]
pub async fn tags(repo: String) -> GitResult<Vec<Tag>> {
    blocking(move || git::refs::tags(Path::new(&repo))).await
}

#[tauri::command]
pub async fn stashes(repo: String) -> GitResult<Vec<StashEntry>> {
    blocking(move || git::stash::list(Path::new(&repo))).await
}

#[tauri::command]
pub async fn tracked_files(repo: String) -> GitResult<Vec<String>> {
    blocking(move || git::history::tracked_files(Path::new(&repo), 200_000)).await
}

/// limit: how many to read at most (the palette asks for more as its "more" row is chosen). 40 if not given.
#[tauri::command]
pub async fn search_commits(repo: String, query: String, limit: Option<u32>) -> GitResult<Vec<Commit>> {
    let limit = limit.unwrap_or(40).clamp(1, 2000);
    blocking(move || git::history::search_commits(Path::new(&repo), &query, limit)).await
}

/// scope: "global" or "local". Without a repository, reads only global values from the home folder.
#[tauri::command]
pub async fn identity(repo: Option<String>, scope: String) -> GitResult<Identity> {
    let dir = repo.map(PathBuf::from).unwrap_or_else(home_dir);
    let flag = if scope == "local" { "--local" } else { "--global" };
    blocking(move || Ok(git::config::identity(&dir, flag))).await
}

#[tauri::command]
pub async fn credential_helper(repo: Option<String>) -> GitResult<String> {
    let dir = repo.map(PathBuf::from).unwrap_or_else(home_dir);
    blocking(move || Ok(git::config::credential_helper(&dir))).await
}

pub fn home_dir() -> PathBuf {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."))
}

#[tauri::command]
pub async fn worktrees(repo: String) -> GitResult<Vec<git::worktrees::Worktree>> {
    blocking(move || git::worktrees::list(Path::new(&repo))).await
}

/// Removes a linked working tree and its folder (force: even with uncommitted changes, which are lost).
#[tauri::command]
pub async fn remove_worktree(repo: String, path: String, force: bool) -> GitResult<()> {
    blocking(move || git::worktrees::remove(Path::new(&repo), &path, force)).await
}

/// Project list for the search box. Recent repositories first, then those found in dev folders.
#[tauri::command]
pub async fn discover_repos<R: Runtime>(app: tauri::AppHandle<R>) -> GitResult<Vec<String>> {
    let recent = recent::load(&config_dir(&app)?);
    blocking(move || Ok(crate::discover::find_repos(&home_dir(), &recent))).await
}

/// Email hash for Gravatar (SHA-256 after trimming and lowercasing). The frontend sends the request per settings.
#[tauri::command]
pub fn email_hash(email: String) -> String {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(email.trim().to_lowercase().as_bytes());
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

/// Remote URLs (SSH host aliases resolved). The remote the current branch tracks, then origin, then the rest.
fn remote_urls_in_order(repo: &Path) -> Vec<String> {
    let mut remotes = git::remote::list(repo).unwrap_or_default();
    let first = git::remote::current_remote(repo);
    remotes.sort_by_key(|r| (Some(&r.name) != first.as_ref(), r.name != "origin"));
    remotes.into_iter().map(|r| r.resolved_url.unwrap_or(r.url)).collect()
}

/// Author avatar (data URL). Uses only ones registered on this repository's remotes (GitLab, GitHub), cached by the app. None: the frontend falls back to Gravatar or initials.
#[tauri::command]
pub async fn author_avatar<R: Runtime>(app: tauri::AppHandle<R>, repo: String, name: String, email: String, oid: String) -> GitResult<Option<String>> {
    let cache_dir = app.path().app_cache_dir().map_err(|e| GitError::new(e.to_string()))?.join("avatars");
    let accounts = crate::settings::load_accounts(&config_dir(&app)?);
    blocking(move || {
        let sources = crate::avatars::sources(&accounts, &remote_urls_in_order(Path::new(&repo)));
        Ok(crate::avatars::lookup(&cache_dir, &home_dir(), &sources, &name, &email, &oid))
    })
    .await
}

/// Commit details (committer, full message, line counts per file).
#[tauri::command]
pub async fn commit_details(repo: String, oid: String) -> GitResult<git::commit_details::CommitDetails> {
    blocking(move || git::commit_details::read(Path::new(&repo), &oid)).await
}

#[tauri::command]
pub async fn range_files(repo: String, from: String, to: String) -> GitResult<Vec<FileChange>> {
    blocking(move || git::range::files(Path::new(&repo), &from, &to)).await
}

#[tauri::command]
pub async fn range_diff(repo: String, from: String, to: String, path: String, orig_path: Option<String>, options: Option<git::diff::DiffOptions>) -> GitResult<git::diff::FileDiff> {
    blocking(move || git::range::file_diff(Path::new(&repo), &from, &to, &path, orig_path.as_deref(), options.unwrap_or_default())).await
}

#[tauri::command]
pub async fn range_stats(repo: String, from: String, to: String) -> GitResult<Vec<git::commit_details::FileStat>> {
    blocking(move || git::range::stats(Path::new(&repo), &from, &to)).await
}
