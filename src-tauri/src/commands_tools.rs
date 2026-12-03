//! Submodules (list, set up and update, add, remove), patch files (inspect, apply) and Git Flow (settings, start, finish).

use crate::backup::Backup;
use crate::commands::{blocking, config_dir};
use crate::git::{
    self, flow::{FinishOptions, FinishOutcome, FlowConfig}, patch::{PatchInfo, PatchOutcome}, submodule::Submodule, GitResult,
};
use std::path::Path;
use tauri::{AppHandle, Runtime};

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

/// Keeps a copy of the uncommitted files inside first; None when there were none.
#[tauri::command]
pub async fn remove_submodule<R: Runtime>(app: AppHandle<R>, repo: String, path: String) -> GitResult<Option<Backup>> {
    let base = config_dir(&app)?;
    blocking(move || crate::submodule_removal::run(&base, Path::new(&repo), &path)).await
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

/// None until Git Flow is set up in this repository.
#[tauri::command]
pub async fn flow_config(repo: String) -> GitResult<Option<FlowConfig>> {
    blocking(move || git::flow::read(Path::new(&repo))).await
}

#[tauri::command]
pub async fn flow_init(repo: String, config: FlowConfig) -> GitResult<()> {
    blocking(move || git::flow::init(Path::new(&repo), &config)).await
}

/// kind: feature, release or hotfix. Returns the new branch's name.
#[tauri::command]
pub async fn flow_start(repo: String, kind: String, name: String, start_at: Option<String>) -> GitResult<String> {
    blocking(move || git::flow::start(Path::new(&repo), &kind, &name, start_at.as_deref())).await
}

#[tauri::command]
pub async fn flow_finish(repo: String, branch: String, options: FinishOptions) -> GitResult<FinishOutcome> {
    blocking(move || git::flow::finish(Path::new(&repo), &branch, &options)).await
}

/// Opens the file's change (staged, or in the working tree) in the diff tool set in git.
#[tauri::command]
pub async fn open_difftool(repo: String, path: String, staged: bool) -> GitResult<()> {
    blocking(move || git::difftool::open(Path::new(&repo), &path, staged)).await
}
