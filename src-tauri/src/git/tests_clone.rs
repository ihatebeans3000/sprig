//! Clone: progress line parsing, target folder checks, real clones (and failures) of temporary repositories. Never touches a real working repository.

use super::clone::{self, parse_progress, target_dir, CloneControl};
use super::runner::{git, Access};
use std::fs;
use tempfile::TempDir;

/// Keeps the user's global git settings (signing, hooks, etc.) out (same values as tests.rs).
fn isolate_env() {
    static ENV: std::sync::Once = std::sync::Once::new();
    ENV.call_once(|| unsafe {
        std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
        std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
    });
}

fn origin_repo() -> TempDir {
    isolate_env();
    let tmp = TempDir::new().unwrap();
    let dir = tmp.path();
    for args in [
        vec!["init", "-q", "-b", "main"], vec!["config", "user.name", "tester"], vec!["config", "user.email", "t@example.com"],
        vec!["config", "commit.gpgsign", "false"],
    ] {
        git(dir, &args, Access::Write).unwrap();
    }
    fs::write(dir.join("a.txt"), "hello\n").unwrap();
    git(dir, &["add", "a.txt"], Access::Write).unwrap();
    git(dir, &["commit", "-q", "-m", "first"], Access::Write).unwrap();
    tmp
}

#[test]
fn progress_lines_give_phase_and_percent() {
    let p = parse_progress("Receiving objects:  45% (450/1000), 1.20 MiB | 2.30 MiB/s");
    assert_eq!((p.phase.as_deref(), p.percent), (Some("Receiving objects"), Some(45)));
    let r = parse_progress("remote: Counting objects: 100% (12/12), done.");
    assert_eq!((r.phase.as_deref(), r.percent), (Some("Counting objects"), Some(100)));
    let other = parse_progress("Cloning into 'x'...");
    assert_eq!((other.phase, other.percent), (None, None));
}

#[test]
fn target_must_be_free() {
    let parent = TempDir::new().unwrap();
    let root = parent.path().to_str().unwrap();
    assert!(target_dir(root, "fresh").is_ok());
    assert!(target_dir(root, "a/b").is_err());
    assert!(target_dir(root, "..").is_err());
    assert!(target_dir("relative/path", "x").is_err());
    fs::create_dir(parent.path().join("empty")).unwrap();
    assert!(target_dir(root, "empty").is_ok(), "an empty folder can be cloned into");
    fs::create_dir(parent.path().join("used")).unwrap();
    fs::write(parent.path().join("used/file"), "x").unwrap();
    assert!(target_dir(root, "used").is_err());
}

#[test]
fn clones_a_local_repository() {
    let origin = origin_repo();
    let parent = TempDir::new().unwrap();
    let target = target_dir(parent.path().to_str().unwrap(), "copy").unwrap();
    let url = origin.path().to_str().unwrap().to_string();
    clone::clone(&CloneControl::default(), &url, &target, false, |_| {}).unwrap();
    assert_eq!(fs::read_to_string(target.join("a.txt")).unwrap(), "hello\n");
}

#[test]
fn failed_clone_leaves_no_folder() {
    isolate_env();
    let parent = TempDir::new().unwrap();
    let target = target_dir(parent.path().to_str().unwrap(), "nothing").unwrap();
    let missing = parent.path().join("no-such-repo").to_str().unwrap().to_string();
    let err = clone::clone(&CloneControl::default(), &missing, &target, false, |_| {}).unwrap_err();
    assert!(!err.message.is_empty());
    assert!(!target.exists(), "the half-made folder is removed");
}

#[test]
fn rejects_option_like_addresses() {
    let parent = TempDir::new().unwrap();
    let target = parent.path().join("x");
    assert!(clone::clone(&CloneControl::default(), "--upload-pack=touch /tmp/pwn", &target, false, |_| {}).is_err());
    assert!(!target.exists());
}
