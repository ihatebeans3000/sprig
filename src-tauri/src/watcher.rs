//! Sends "repo-changed" to the frontend when files in the open repository change (batched, once per 0.7 s).
//! Ignores object, log and lock file changes inside .git (noise from our own git calls).

use notify_debouncer_mini::{new_debouncer, notify::RecursiveMode, DebounceEventResult, DebouncedEventBatch, Debouncer};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Runtime};

pub struct WatchState(pub Mutex<Option<Debouncer<notify_debouncer_mini::notify::RecommendedWatcher>>>);

fn is_noise(path: &Path) -> bool {
    let s = path.to_string_lossy();
    let in_git = s.contains("/.git/") || s.contains("\\.git\\");
    let git_noise = ["objects", "logs", ".lock", "FETCH_HEAD", "fsmonitor"].iter().any(|n| s.contains(n));
    in_git && git_noise
}

pub fn watch<R: Runtime>(app: AppHandle<R>, state: &WatchState, root: PathBuf) -> Result<(), String> {
    let emit_app = app.clone();
    let root_text = root.to_string_lossy().into_owned();
    let mut debouncer = new_debouncer(Duration::from_millis(700), move |res: DebounceEventResult| {
        let Ok(DebouncedEventBatch::Events(events)) = res else { return };
        if events.iter().any(|e| !is_noise(&e.path)) {
            let _ = emit_app.emit("repo-changed", root_text.clone());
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
