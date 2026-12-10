//! Sends "repo-changed" to the frontend when files in the open repository change (batched, once per 0.7 s), with
//! what to reload: the status or everything (watch_scope.rs). Ignored files and this app's own git calls send nothing.

use crate::git::writes;
use crate::watch_scope::{Scope, Watched};
use notify_debouncer_mini::{new_debouncer, notify::RecursiveMode, DebounceEventResult, DebouncedEventBatch, Debouncer};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Runtime};

pub struct WatchState(pub Mutex<Option<Debouncer<notify_debouncer_mini::notify::RecommendedWatcher>>>);

/// How long after this app's own git call the .git changes it made are left out (the batch arrives up to ~1.4 s later).
const OWN_WRITE_GRACE: Duration = Duration::from_millis(1500);

#[derive(Clone, Serialize)]
struct RepoChanged {
    root: String,
    scope: Scope,
}

pub fn watch<R: Runtime>(app: AppHandle<R>, state: &WatchState, root: PathBuf) -> Result<(), String> {
    let watched = Watched::new(root.clone());
    let root_text = root.to_string_lossy().into_owned();
    let mut debouncer = new_debouncer(Duration::from_millis(700), move |res: DebounceEventResult| {
        let Ok(DebouncedEventBatch::Events(events)) = res else { return };
        let paths: Vec<PathBuf> = events.into_iter().map(|e| e.path).collect();
        let scope = watched.scope(&paths, writes::wrote_recently(&watched.root, OWN_WRITE_GRACE));
        if scope != Scope::None {
            let _ = app.emit("repo-changed", RepoChanged { root: root_text.clone(), scope });
        }
    })
    .map_err(|e| e.to_string())?;
    debouncer.watcher().watch(&root, RecursiveMode::Recursive).map_err(|e| e.to_string())?;
    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    *slot = Some(debouncer); // The previous watch drops here and stops.
    Ok(())
}

pub fn stop(state: &WatchState) {
    if let Ok(mut slot) = state.0.lock() {
        *slot = None;
    }
}
