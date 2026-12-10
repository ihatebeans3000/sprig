//! What the file watcher reloads for a batch of changes, against real git (ignored files, other worktrees, refs).

use crate::git::runner::{git, Access};
use crate::watch_scope::{Scope, Watched};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Once;
use tempfile::TempDir;

static ENV: Once = Once::new();

fn run(d: &Path, args: &[&str]) {
    git(d, args, Access::Read).unwrap_or_else(|e| panic!("git {args:?}: {e}"));
}

/// A repository ignoring build/, with one commit, a file force-added under build/ and a linked worktree at <tmp>/wt.
fn repo() -> (TempDir, PathBuf) {
    ENV.call_once(|| unsafe {
        std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
        std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
    });
    let tmp = TempDir::new().unwrap();
    let d = tmp.path().join("repo");
    fs::create_dir_all(d.join("build")).unwrap();
    for args in [&["init", "-q", "-b", "main"][..], &["config", "user.name", "T"], &["config", "user.email", "t@example.com"]] {
        run(&d, args);
    }
    fs::write(d.join(".gitignore"), "build/\n").unwrap();
    fs::write(d.join("a.txt"), "a\n").unwrap();
    fs::write(d.join("build/out.o"), "o").unwrap();
    fs::write(d.join("build/keep.txt"), "k").unwrap();
    run(&d, &["add", "-A"]);
    run(&d, &["add", "-f", "build/keep.txt"]);
    run(&d, &["commit", "-q", "-m", "a"]);
    run(&d, &["worktree", "add", "-q", "-b", "wt", tmp.path().join("wt").to_str().unwrap()]);
    (tmp, d)
}

fn scope(root: &Path, rels: &[&str], own_write: bool) -> Scope {
    let paths: Vec<PathBuf> = rels.iter().map(|r| root.join(r)).collect();
    Watched::new(root.to_path_buf()).scope(&paths, own_write)
}

#[test]
fn ignored_files_reload_nothing_even_when_deleted_but_a_tracked_one_among_them_does() {
    let (_tmp, d) = repo();
    assert_eq!(scope(&d, &["build/out.o", "build/gone.o"], false), Scope::None);
    assert_eq!(scope(&d, &["build/out.o", "build/keep.txt"], false), Scope::Status);
    assert_eq!(scope(&d, &["a.txt"], false), Scope::Status);
    assert_eq!(scope(&d, &["new dir/new file.txt"], false), Scope::Status);
}

#[test]
fn inside_git_the_index_is_status_refs_are_everything_and_noise_is_nothing() {
    let (_tmp, d) = repo();
    assert_eq!(scope(&d, &[".git/index"], false), Scope::Status);
    assert_eq!(scope(&d, &[".git/refs/heads/main", ".git/index"], false), Scope::All);
    assert_eq!(scope(&d, &[".git/HEAD"], false), Scope::All);
    assert_eq!(scope(&d, &[".git/objects/ab/cdef", ".git/logs/HEAD", ".git/index.lock", ".git/FETCH_HEAD"], false), Scope::None);
}

#[test]
fn another_worktrees_index_is_nothing_but_its_head_is_shown() {
    let (_tmp, d) = repo();
    assert_eq!(scope(&d, &[".git/worktrees/wt/index", ".git/worktrees/wt/logs/HEAD", ".git/worktrees/wt/ORIG_HEAD"], false), Scope::None);
    assert_eq!(scope(&d, &[".git/worktrees/wt/HEAD"], false), Scope::All);
    assert_eq!(scope(&d, &[".git/worktrees/wt"], false), Scope::All);
}

#[test]
fn right_after_own_git_call_only_working_files_count() {
    let (_tmp, d) = repo();
    assert_eq!(scope(&d, &[".git/refs/heads/main", ".git/index"], true), Scope::None);
    assert_eq!(scope(&d, &[".git/index", "a.txt"], true), Scope::Status);
}

#[test]
fn in_a_linked_worktree_any_change_that_counts_reloads_everything() {
    let (tmp, _d) = repo();
    let wt = tmp.path().join("wt");
    assert_eq!(scope(&wt, &["a.txt"], false), Scope::All);
    assert_eq!(scope(&wt, &["build/out.o"], false), Scope::None);
}

#[test]
fn a_path_outside_the_root_reads_the_status() {
    let (tmp, d) = repo();
    let paths = vec![tmp.path().join("elsewhere.txt")];
    assert_eq!(Watched::new(d).scope(&paths, false), Scope::Status);
}

/// The watcher before scopes: any change outside .git's objects, logs, locks, FETCH_HEAD and fsmonitor reloaded all.
fn old_reload(path: &Path) -> bool {
    let s = path.to_string_lossy();
    let in_git = s.contains("/.git/") || s.contains("\\.git\\");
    !(in_git && ["objects", "logs", ".lock", "FETCH_HEAD", "fsmonitor"].iter().any(|n| s.contains(n)))
}

/// Measures a real repository: SPRIG_WATCH_ROOT=<repo> SPRIG_WATCH_SECS=120 cargo test watch_live -- --ignored --nocapture
/// Watches only (reads nothing but file events) and counts reloads the old and the new watcher would send.
#[test]
#[ignore]
fn watch_live() {
    use notify_debouncer_mini::{new_debouncer, notify::RecursiveMode, DebouncedEventBatch};
    let root = PathBuf::from(std::env::var("SPRIG_WATCH_ROOT").expect("SPRIG_WATCH_ROOT"));
    let secs: u64 = std::env::var("SPRIG_WATCH_SECS").ok().and_then(|s| s.parse().ok()).unwrap_or(60);
    let (tx, rx) = std::sync::mpsc::channel::<Vec<PathBuf>>();
    let mut deb = new_debouncer(std::time::Duration::from_millis(700), move |res: notify_debouncer_mini::DebounceEventResult| {
        if let Ok(DebouncedEventBatch::Events(ev)) = res { let _ = tx.send(ev.into_iter().map(|e| e.path).collect()); }
    }).unwrap();
    deb.watcher().watch(&root, RecursiveMode::Recursive).unwrap();
    let watched = Watched::new(root.clone());
    let end = std::time::Instant::now() + std::time::Duration::from_secs(secs);
    let (mut batches, mut old, mut status, mut all) = (0, 0, 0, 0);
    let mut why: std::collections::BTreeMap<String, usize> = Default::default();
    while let Ok(paths) = rx.recv_timeout(end.saturating_duration_since(std::time::Instant::now())) {
        batches += 1;
        if paths.iter().any(|p| old_reload(p)) { old += 1; }
        match watched.scope(&paths, false) { Scope::All => all += 1, Scope::Status => status += 1, Scope::None => {} }
        for p in paths.iter().filter(|p| old_reload(p)) {
            let rel = p.strip_prefix(&root).unwrap_or(p).components().take(3).map(|c| c.as_os_str().to_string_lossy().into_owned()).collect::<Vec<_>>().join("/");
            *why.entry(rel).or_default() += 1;
        }
    }
    println!("{secs}s, {batches} batches: old watcher reloaded everything {old} times; new: everything {all}, status only {status}");
    let mut top: Vec<_> = why.into_iter().collect();
    top.sort_by(|a, b| b.1.cmp(&a.1));
    for (dir, n) in top.into_iter().take(12) { println!("{n:>7}  {dir}"); }
}
