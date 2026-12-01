//! Getting work back: restoring backups of discarded files, undoing the last commit, moving the branch back along its
//! reflog, and asking before ⌘Q quits with unsaved edits in the file editor.

use crate::backup::{self, Backup};
use crate::commands::{blocking, config_dir};
use crate::git::{self, history::ResetMode, undo::ReflogEntry, GitResult};
use serde::Serialize;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager, Runtime};

#[tauri::command]
pub async fn list_backups<R: Runtime>(app: tauri::AppHandle<R>, repo: String) -> GitResult<Vec<Backup>> {
    let base = config_dir(&app)?;
    blocking(move || Ok(backup::list(&base, Path::new(&repo)))).await
}

/// Puts a backup's files back. Returns the backup of what was there just before (so this can be undone too).
#[tauri::command]
pub async fn restore_backup<R: Runtime>(app: tauri::AppHandle<R>, repo: String, id: String) -> GitResult<Backup> {
    let base = config_dir(&app)?;
    blocking(move || backup::restore(&base, Path::new(&repo), &id)).await
}

#[tauri::command]
pub async fn commit_is_pushed(repo: String, oid: String) -> GitResult<bool> {
    blocking(move || git::undo::is_pushed(Path::new(&repo), &oid)).await
}

#[tauri::command]
pub async fn undo_commit(repo: String, made: String, before: Option<String>) -> GitResult<()> {
    blocking(move || git::undo::undo_commit(Path::new(&repo), &made, before.as_deref())).await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchHistory {
    pub branch: String,
    pub entries: Vec<ReflogEntry>,
}

#[tauri::command]
pub async fn branch_reflog(repo: String) -> GitResult<BranchHistory> {
    blocking(move || git::undo::branch_reflog(Path::new(&repo), 100).map(|(branch, entries)| BranchHistory { branch, entries })).await
}

/// Moves the current branch to a commit from its reflog, keeping local changes (git reset --keep).
#[tauri::command]
pub async fn restore_branch(repo: String, oid: String) -> GitResult<()> {
    blocking(move || git::history::reset(Path::new(&repo), &oid, ResetMode::Keep)).await
}

/// Whether the file editor has unsaved edits (the frontend keeps this up to date).
#[derive(Default)]
pub struct UnsavedEdits(pub AtomicBool);

#[tauri::command]
pub fn set_unsaved(state: tauri::State<'_, UnsavedEdits>, value: bool) {
    state.0.store(value, Ordering::Relaxed);
}

#[tauri::command]
pub fn quit_app<R: Runtime>(app: tauri::AppHandle<R>) {
    app.exit(0);
}

/// ⌘Q from the menu: quits at once unless there are unsaved edits; then the frontend asks first ("quit-requested").
/// Decided here, not in the page, so a stuck page can't block quitting. (Only the macOS menu has a Quit item.)
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn on_quit<R: Runtime>(app: &tauri::AppHandle<R>) {
    let unsaved = app.try_state::<UnsavedEdits>().is_some_and(|s| s.0.load(Ordering::Relaxed));
    if unsaved {
        let _ = app.emit("quit-requested", ());
    } else {
        app.exit(0);
    }
}
