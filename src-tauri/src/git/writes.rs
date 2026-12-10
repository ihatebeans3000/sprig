//! When this app last changed each repository, so the file watcher can tell the changes its own git calls make
//! (the app reloads after them anyway) from changes made outside.

use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

#[derive(Default)]
struct Activity {
    running: usize,
    last: Option<Instant>,
}

fn table() -> &'static Mutex<HashMap<String, Activity>> {
    static TABLE: OnceLock<Mutex<HashMap<String, Activity>>> = OnceLock::new();
    TABLE.get_or_init(Default::default)
}

fn key(repo: &Path) -> String {
    repo.to_string_lossy().trim_end_matches(['/', '\\']).to_string()
}

/// A git call that changes `repo` is running until this drops.
pub struct WriteGuard(String);

pub fn begin(repo: &Path) -> WriteGuard {
    let k = key(repo);
    if let Ok(mut t) = table().lock() {
        t.entry(k.clone()).or_default().running += 1;
    }
    WriteGuard(k)
}

impl Drop for WriteGuard {
    fn drop(&mut self) {
        if let Ok(mut t) = table().lock() {
            let a = t.entry(self.0.clone()).or_default();
            a.running = a.running.saturating_sub(1);
            a.last = Some(Instant::now());
        }
    }
}

/// A git call of this app changed `repo` within `grace`, or is changing it now.
pub fn wrote_recently(repo: &Path, grace: Duration) -> bool {
    let Ok(t) = table().lock() else { return false };
    t.get(&key(repo)).is_some_and(|a| a.running > 0 || a.last.is_some_and(|l| l.elapsed() < grace))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_write_counts_while_running_and_for_a_while_after() {
        let repo = Path::new("/tmp/sprig-writes-test");
        assert!(!wrote_recently(repo, Duration::from_secs(5)));
        let guard = begin(repo);
        assert!(wrote_recently(repo, Duration::ZERO));
        drop(guard);
        assert!(wrote_recently(Path::new("/tmp/sprig-writes-test/"), Duration::from_secs(5)));
        assert!(!wrote_recently(repo, Duration::ZERO));
        assert!(!wrote_recently(Path::new("/tmp/other"), Duration::from_secs(5)));
    }
}
