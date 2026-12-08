//! Where a branch started from its base, against real git in temporary repositories.

use super::branch_start::{default_base, find};
use super::runner::{git, Access};
use super::status::ChangeKind;
use std::fs;
use std::path::Path;
use std::sync::Once;
use tempfile::TempDir;

static ENV: Once = Once::new();

fn run(d: &Path, args: &[&str]) -> String {
    git(d, args, Access::Write).unwrap().text().trim().to_string()
}

fn commit(d: &Path, files: &[(&str, &str)], message: &str) -> String {
    for (name, text) in files {
        fs::write(d.join(name), text).unwrap();
    }
    run(d, &["add", "-A"]);
    run(d, &["commit", "-q", "-m", message]);
    run(d, &["rev-parse", "HEAD"])
}

/// main with a.txt and b.txt, then main moves on (c.txt) after topic left it.
fn repo() -> (TempDir, String) {
    ENV.call_once(|| unsafe {
        std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
        std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
    });
    let tmp = TempDir::new().unwrap();
    let d = tmp.path();
    for args in [&["init", "-q", "-b", "main"][..], &["config", "user.name", "T"], &["config", "user.email", "t@example.com"]] {
        run(d, args);
    }
    let start = commit(d, &[("a.txt", "a\n"), ("b.txt", "b\nb\nb\nb\n"), ("d.txt", "d\n")], "start");
    run(d, &["checkout", "-q", "-b", "topic"]);
    run(d, &["checkout", "-q", "main"]);
    commit(d, &[("c.txt", "c\n")], "main moves on");
    run(d, &["checkout", "-q", "topic"]);
    (tmp, start)
}

fn kinds(d: &Path, base: Option<&str>) -> Vec<(String, ChangeKind, Option<String>)> {
    let mut files: Vec<_> = find(d, base).unwrap().files.into_iter().map(|f| (f.path, f.kind, f.orig_path)).collect();
    files.sort_by(|a, b| a.0.cmp(&b.0));
    files
}

#[test]
fn branch_changes_include_commits_and_the_working_tree_but_not_the_base_moving_on() {
    let (tmp, start) = repo();
    let d = tmp.path();
    commit(d, &[("a.txt", "a changed\n")], "change a");
    run(d, &["mv", "b.txt", "b2.txt"]);
    run(d, &["commit", "-q", "-m", "rename b"]);
    fs::write(d.join("d.txt"), "d not committed\n").unwrap();
    fs::write(d.join("untracked.txt"), "u\n").unwrap();
    assert_eq!(find(d, Some("main")).unwrap().oid, start);
    assert_eq!(kinds(d, Some("main")), vec![
        ("a.txt".into(), ChangeKind::Modified, None),
        ("b2.txt".into(), ChangeKind::Renamed, Some("b.txt".into())),
        ("d.txt".into(), ChangeKind::Modified, None),
    ]);
}

#[test]
fn the_default_base_is_main_without_a_remote_or_git_flow() {
    let (tmp, _) = repo();
    assert_eq!(default_base(tmp.path()).unwrap(), "main");
    assert_eq!(find(tmp.path(), None).unwrap().base, "main");
}

#[test]
fn git_flow_compares_a_feature_branch_with_develop() {
    let (tmp, _) = repo();
    let d = tmp.path();
    run(d, &["branch", "develop", "main"]);
    for (k, v) in [("gitflow.branch.master", "main"), ("gitflow.branch.develop", "develop"), ("gitflow.prefix.feature", "feature/")] {
        run(d, &["config", k, v]);
    }
    run(d, &["checkout", "-q", "-b", "feature/x"]);
    assert_eq!(default_base(d).unwrap(), "develop");
}

#[test]
fn the_remote_default_branch_wins_over_local_names() {
    let (tmp, start) = repo();
    let d = tmp.path();
    run(d, &["remote", "add", "origin", "https://example.com/r.git"]);
    run(d, &["update-ref", "refs/remotes/origin/develop", &start]);
    run(d, &["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/develop"]);
    assert_eq!(default_base(d).unwrap(), "origin/develop");
}

#[test]
fn no_shared_commit_bad_names_and_no_commits_are_errors() {
    let (tmp, _) = repo();
    let d = tmp.path();
    assert!(find(d, Some("-x")).is_err());
    assert!(find(d, Some("nope")).unwrap_err().to_string().contains("no branch nope"));
    run(d, &["checkout", "-q", "--orphan", "alone"]);
    commit(d, &[("z.txt", "z\n")], "alone");
    assert!(find(d, Some("main")).unwrap_err().to_string().contains("shares no commit"));
    let empty = TempDir::new().unwrap();
    run(empty.path(), &["init", "-q", "-b", "main"]);
    assert!(find(empty.path(), None).unwrap_err().to_string().contains("no commits yet"));
}
