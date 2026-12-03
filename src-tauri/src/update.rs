//! Updates from the release page. Only builds made by the release workflow look for them (SPRIG_RELEASE is set
//! when it compiles them): a build made on this computer would otherwise offer to replace itself with the last release.
//!
//! Any failure ends quietly: no network, a release page that can't be read (the repository is private), a manifest
//! without this platform, a bad signature or a folder that can't be written. The automatic check then just finds
//! nothing; a check the user asked for says why.

use crate::git::{GitError, GitResult};
use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, Runtime, State};
use tauri_plugin_updater::{Update, UpdaterExt};

pub const IS_RELEASE_BUILD: bool = option_env!("SPRIG_RELEASE").is_some();

/// A downloaded and verified update, installed when the user restarts.
#[derive(Default)]
pub struct PendingUpdate(Mutex<Option<(Update, Vec<u8>)>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppVersion {
    version: String,
    release_build: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ReadyUpdate {
    version: String,
    notes: Option<String>,
}

#[derive(Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum UpdateStatus {
    /// Built outside the release workflow: it doesn't look.
    LocalBuild,
    UpToDate,
    /// Downloaded and verified; installs on restart.
    Ready(ReadyUpdate),
    Failed { reason: String },
}

#[tauri::command]
pub fn app_version<R: Runtime>(app: AppHandle<R>) -> AppVersion {
    AppVersion { version: app.package_info().version.to_string(), release_build: IS_RELEASE_BUILD }
}

/// The update downloaded earlier, if any. Doesn't go online.
#[tauri::command]
pub fn ready_update(pending: State<'_, PendingUpdate>) -> Option<ReadyUpdate> {
    pending.0.lock().ok()?.as_ref().map(|(update, _)| describe(update))
}

/// Looks for a newer release and downloads it. Never fails: problems come back as `Failed`.
#[tauri::command]
pub async fn check_update<R: Runtime>(app: AppHandle<R>, pending: State<'_, PendingUpdate>) -> Result<UpdateStatus, ()> {
    if !IS_RELEASE_BUILD {
        return Ok(UpdateStatus::LocalBuild);
    }
    if let Some(ready) = ready_update(pending.clone()) {
        return Ok(UpdateStatus::Ready(ready));
    }
    Ok(match fetch(&app).await {
        Ok(Some((update, bytes))) => {
            let ready = describe(&update);
            if let Ok(mut slot) = pending.0.lock() {
                *slot = Some((update, bytes));
            }
            UpdateStatus::Ready(ready)
        }
        Ok(None) => UpdateStatus::UpToDate,
        Err(reason) => UpdateStatus::Failed { reason },
    })
}

async fn fetch<R: Runtime>(app: &AppHandle<R>) -> Result<Option<(Update, Vec<u8>)>, String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    let Some(update) = updater.check().await.map_err(reason)? else {
        return Ok(None);
    };
    let bytes = update.download(|_, _| {}, || {}).await.map_err(reason)?;
    Ok(Some((update, bytes)))
}

fn describe(update: &Update) -> ReadyUpdate {
    ReadyUpdate { version: update.version.clone(), notes: update.body.clone().filter(|b| !b.trim().is_empty()) }
}

fn reason(e: tauri_plugin_updater::Error) -> String {
    match e {
        tauri_plugin_updater::Error::ReleaseNotFound => "The release page couldn't be read (it may not be public yet).".into(),
        other => other.to_string(),
    }
}

/// Installs the downloaded update and starts the new version (on Windows the installer takes over and closes the app).
#[tauri::command]
pub fn install_update<R: Runtime>(app: AppHandle<R>, pending: State<'_, PendingUpdate>) -> GitResult<()> {
    let taken = pending.0.lock().ok().and_then(|mut slot| slot.take());
    let Some((update, bytes)) = taken else {
        return Err(GitError::new("There's no downloaded update. Check for updates again."));
    };
    update.install(&bytes).map_err(|e| GitError::new(format!("Couldn't install the update: {e}")))?;
    relaunch(&app)
}

/// Starts the new version in front. Tauri's own restart opens it in the background (`open -g`), which leaves the
/// window behind whatever app macOS brings forward when this one quits.
#[cfg(target_os = "macos")]
fn relaunch<R: Runtime>(app: &AppHandle<R>) -> ! {
    let bundle = std::env::current_exe().ok().and_then(|exe| Some(exe.parent()?.parent()?.parent()?.to_path_buf()));
    if let Some(bundle) = bundle.filter(|b| b.extension().is_some_and(|e| e == "app")) {
        app.cleanup_before_exit();
        let opened = std::process::Command::new("/usr/bin/open").arg("-n").arg(&bundle).stdin(std::process::Stdio::null()).output();
        if opened.is_ok_and(|o| o.status.success()) {
            std::process::exit(0);
        }
    }
    app.restart()
}

#[cfg(not(target_os = "macos"))]
fn relaunch<R: Runtime>(app: &AppHandle<R>) -> ! {
    app.restart()
}
