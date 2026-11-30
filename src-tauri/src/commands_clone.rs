//! Repository clone command. Progress goes out as "clone-progress" events (only when the phase or percentage changes).

use crate::commands::blocking;
use crate::git::clone::{self, CloneControl, CloneProgress};
use crate::git::GitResult;
use tauri::{Emitter, Runtime, State};

/// Clones url into folder name inside parent and returns the created folder path.
#[tauri::command]
pub async fn clone_repo<R: Runtime>(
    app: tauri::AppHandle<R>,
    control: State<'_, CloneControl>,
    url: String,
    parent: String,
    name: String,
    submodules: bool,
) -> GitResult<String> {
    let target = clone::target_dir(&parent, &name)?;
    let (control, path) = (control.inner().clone(), target.clone());
    blocking(move || {
        let mut last: Option<(Option<String>, Option<u8>)> = None;
        clone::clone(&control, url.trim(), &path, submodules, |p: CloneProgress| {
            let key = (p.phase.clone(), p.percent);
            if p.percent.is_some() && last.as_ref() == Some(&key) {
                return;
            }
            last = Some(key);
            let _ = app.emit("clone-progress", p);
        })
    })
    .await?;
    Ok(target.to_string_lossy().into_owned())
}

/// Stops the running clone. false if there is nothing to stop.
#[tauri::command]
pub fn cancel_clone(control: State<'_, CloneControl>) -> bool {
    control.cancel()
}
