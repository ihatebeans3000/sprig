//! Submodules (list, set up and update, add, remove) and patch files (inspect, apply).

use crate::commands::blocking;
use crate::git::{self, patch::{PatchInfo, PatchOutcome}, submodule::Submodule, GitResult};
use std::path::Path;

#[tauri::command]
pub async fn submodules(repo: String) -> GitResult<Vec<Submodule>> {
    blocking(move || git::submodule::list(Path::new(&repo))).await
}

/// path None: every submodule.
#[tauri::command]
pub async fn update_submodules(repo: String, path: Option<String>) -> GitResult<()> {
    blocking(move || git::submodule::update(Path::new(&repo), path.as_deref())).await
}

#[tauri::command]
pub async fn add_submodule(repo: String, url: String, path: String) -> GitResult<()> {
    blocking(move || git::submodule::add(Path::new(&repo), &url, &path)).await
}

#[tauri::command]
pub async fn remove_submodule(repo: String, path: String) -> GitResult<()> {
    blocking(move || git::submodule::remove(Path::new(&repo), &path)).await
}

#[tauri::command]
pub async fn inspect_patch(repo: String, file: String) -> GitResult<PatchInfo> {
    blocking(move || git::patch::inspect(Path::new(&repo), &file)).await
}

/// mode: worktree, index or commits (git am).
#[tauri::command]
pub async fn apply_patch(repo: String, file: String, mode: String, three_way: bool) -> GitResult<PatchOutcome> {
    blocking(move || git::patch::apply(Path::new(&repo), &file, &mode, three_way)).await
}
