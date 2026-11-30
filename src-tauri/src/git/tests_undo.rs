//! Undoing the last commit and reading the branch reflog, in temporary repositories.

use super::runner::{git, Access};
use super::undo::{branch_reflog, is_pushed, undo_commit};
use std::fs;
use std::path::Path;
use std::sync::Once;
use tempfile::TempDir;

static ENV: Once = Once::new();

fn sh(d: &Path, args: &[&str]) -> String {
    git(d, args, Access::Write).unwrap_or_else(|e| panic!("git {args:?}: {}", e.message)).text().trim().to_string()
}

fn repo() -> TempDir {
    ENV.call_once(|| unsafe {
        std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
        std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
    });
    let tmp = TempDir::new().unwrap();
    for a in [&["init", "-q", "-b", "main"][..], &["config", "user.name", "T"], &["config", "user.email", "t@example.com"]] {
        sh(tmp.path(), a);
    }
    tmp
}

fn commit(d: &Path, file: &str, text: &str, msg: &str) -> String {
    fs::write(d.join(file), text).unwrap();
    sh(d, &["add", "-A"]);
    sh(d, &["commit", "-q", "-m", msg]);
    sh(d, &["rev-parse", "HEAD"])
}

#[test]
fn undoes_a_commit_and_keeps_its_changes_staged() {
    let tmp = repo();
    let d = tmp.path();
    let first = commit(d, "a.txt", "1\n", "first");
    let second = commit(d, "a.txt", "2\n", "second");
    undo_commit(d, &second, Some(&first)).unwrap();
    assert_eq!(sh(d, &["rev-parse", "HEAD"]), first);
    assert_eq!(sh(d, &["diff", "--cached", "--name-only"]), "a.txt", "the change is staged again");
}

#[test]
fn undoes_an_amend_back_to_the_commit_before_it() {
    let tmp = repo();
    let d = tmp.path();
    let first = commit(d, "a.txt", "1\n", "first");
    fs::write(d.join("a.txt"), "1 amended\n").unwrap();
    sh(d, &["commit", "-q", "-a", "--amend", "-m", "first, amended"]);
    let amended = sh(d, &["rev-parse", "HEAD"]);
    undo_commit(d, &amended, Some(&first)).unwrap();
    assert_eq!(sh(d, &["log", "-1", "--format=%s"]), "first");
}

#[test]
fn undoes_the_very_first_commit() {
    let tmp = repo();
    let d = tmp.path();
    let only = commit(d, "a.txt", "1\n", "first");
    undo_commit(d, &only, None).unwrap();
    assert!(git(d, &["rev-parse", "--verify", "-q", "HEAD"], Access::Read).is_err(), "no commits left");
    assert!(sh(d, &["status", "--porcelain"]).contains("A  a.txt"), "the file stays staged");
}

#[test]
fn refuses_when_the_branch_moved_on() {
    let tmp = repo();
    let d = tmp.path();
    let first = commit(d, "a.txt", "1\n", "first");
    let second = commit(d, "a.txt", "2\n", "second");
    commit(d, "a.txt", "3\n", "third");
    assert!(undo_commit(d, &second, Some(&first)).is_err());
    assert!(!is_pushed(d, &second).unwrap(), "no remote, so not pushed");
}

#[test]
fn reads_the_branch_reflog_newest_first() {
    let tmp = repo();
    let d = tmp.path();
    commit(d, "a.txt", "1\n", "first");
    commit(d, "a.txt", "2\n", "second");
    let (branch, entries) = branch_reflog(d, 10).unwrap();
    assert_eq!(branch, "main");
    assert!(entries[0].action.contains("second") && entries[1].action.contains("first"), "{entries:?}");
}
