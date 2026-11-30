//! The conflict screen's backend against a real merge conflict: read, start over, resolve and stage.

use super::conflict::{read, resolve, restart, Resolution, ShownPart};
use super::runner::{git, Access};
use std::fs;
use std::path::Path;
use std::sync::Once;
use tempfile::TempDir;

static ENV: Once = Once::new();

fn sh(d: &Path, args: &[&str]) {
    git(d, args, Access::Write).unwrap_or_else(|e| panic!("git {args:?}: {}", e.message));
}

fn conflicted() -> TempDir {
    ENV.call_once(|| unsafe {
        std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
        std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
    });
    let tmp = TempDir::new().unwrap();
    let d = tmp.path();
    for a in [&["init", "-q", "-b", "main"][..], &["config", "user.name", "T"], &["config", "user.email", "t@example.com"]] {
        sh(d, a);
    }
    let commit = |text: &str, msg: &str| { fs::write(d.join("a.txt"), text).unwrap(); sh(d, &["commit", "-q", "-am", msg]); };
    fs::write(d.join("a.txt"), "1\n2\n3\n").unwrap();
    sh(d, &["add", "-A"]);
    sh(d, &["commit", "-q", "-m", "base"]);
    sh(d, &["checkout", "-q", "-b", "topic"]);
    commit("1\ntwo-topic\n3\n", "topic");
    sh(d, &["checkout", "-q", "main"]);
    commit("1\ntwo-main\n3\n", "main");
    assert!(git(d, &["merge", "topic"], Access::Write).is_err(), "the merge should stop at a conflict");
    tmp
}

#[test]
fn reads_resolves_and_stages_a_real_conflict() {
    let tmp = conflicted();
    let d = tmp.path();
    let parts = read(d, "a.txt").unwrap().expect("markers");
    let conflicts: Vec<&ShownPart> = parts.iter().filter(|p| matches!(p, ShownPart::Conflict { .. })).collect();
    assert_eq!(conflicts.len(), 1);
    resolve(d, "a.txt", &[Resolution::OursThenTheirs]).unwrap();
    assert_eq!(fs::read_to_string(d.join("a.txt")).unwrap(), "1\ntwo-main\ntwo-topic\n3\n");
    let status = git(d, &["status", "--porcelain"], Access::Read).unwrap().text();
    assert!(status.starts_with("M  a.txt"), "resolved and staged: {status:?}");
}

#[test]
fn starts_over_from_git_markers() {
    let tmp = conflicted();
    let d = tmp.path();
    fs::write(d.join("a.txt"), "half edited\n").unwrap();
    assert!(read(d, "a.txt").unwrap().is_none(), "no markers left");
    restart(d, "a.txt").unwrap();
    assert!(read(d, "a.txt").unwrap().is_some(), "markers are back");
}
