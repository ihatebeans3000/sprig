//! A server makes a tag again on another commit: fetch still succeeds and lists it, both sides are described, and
//! replacing takes the server's. Real git, temporary repositories and local bare remotes only.

use super::runner::{git, Access};
use super::{remote, tag_moves};
use std::path::Path;
use std::sync::Once;
use tempfile::TempDir;

static ENV: Once = Once::new();

fn sh(dir: &Path, args: &[&str]) -> String {
    ENV.call_once(|| unsafe {
        std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
        std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
    });
    let out = git(dir, args, Access::Write).unwrap_or_else(|e| panic!("git {args:?}: {}", e.message));
    out.text().trim().to_string()
}

/// <tmp>/src with commits "old" and "new", bare copies a.git and b.git, and <tmp>/work cloned from a.git with b.git as
/// "second". Tag v1.0+x is on "old" everywhere (annotated); work has fetched it.
fn setup() -> TempDir {
    let tmp = TempDir::new().unwrap();
    let src = tmp.path().join("src");
    std::fs::create_dir_all(&src).unwrap();
    for args in [&["init", "-q", "-b", "main"][..], &["config", "user.name", "T"], &["config", "user.email", "t@example.com"]] {
        sh(&src, args);
    }
    sh(&src, &["commit", "-q", "--allow-empty", "-m", "old"]);
    sh(&src, &["tag", "-a", "v1.0+x", "-m", "first"]);
    sh(&src, &["commit", "-q", "--allow-empty", "-m", "new"]);
    for bare in ["a.git", "b.git"] {
        sh(tmp.path(), &["clone", "-q", "--bare", "src", bare]);
    }
    sh(tmp.path(), &["clone", "-q", "a.git", "work"]);
    sh(&tmp.path().join("work"), &["remote", "add", "second", "../b.git"]);
    sh(&tmp.path().join("work"), &["fetch", "-q", "--all", "--tags"]);
    tmp
}

fn retag(bare: &Path) {
    sh(bare, &["tag", "-f", "-a", "v1.0+x", "-m", "again", "main"]);
}

#[test]
fn a_moved_tag_leaves_the_fetch_done_and_is_listed_with_its_remote() {
    let tmp = setup();
    let work = tmp.path().join("work");
    retag(&tmp.path().join("a.git"));
    sh(&tmp.path().join("a.git"), &["branch", "fresh", "main"]);
    let fetched = remote::fetch(&work).expect("fetch is done despite the tag");
    assert_eq!(fetched.moved_tags, vec![tag_moves::MovedTag { remote: "origin".into(), tag: "v1.0+x".into() }]);
    assert!(sh(&work, &["branch", "-r"]).contains("origin/fresh"), "the rest came in");
}

#[test]
fn both_sides_are_described_and_replacing_takes_the_servers() {
    let tmp = setup();
    let work = tmp.path().join("work");
    retag(&tmp.path().join("a.git"));
    // The same tag object on both servers (made separately, two tag objects would differ and stay apart).
    sh(&tmp.path().join("a.git"), &["push", "-q", "-f", "../b.git", "refs/tags/v1.0+x"]);
    let moved = remote::fetch(&work).unwrap().moved_tags;
    assert_eq!(moved.iter().map(|m| m.remote.as_str()).collect::<Vec<_>>(), ["origin", "second"]);
    let d = &tag_moves::describe(&work, &moved).unwrap()[0];
    assert_eq!(d.local.as_ref().and_then(|s| s.subject.as_deref()), Some("old"));
    assert_eq!(d.server.as_ref().and_then(|s| s.subject.as_deref()), Some("new"));
    assert!(d.is_kept, "main still holds the old commit");
    tag_moves::replace(&work, &moved).unwrap();
    assert_eq!(sh(&work, &["log", "-1", "--format=%s", "v1.0+x"]), "new");
    assert!(remote::fetch(&work).unwrap().moved_tags.is_empty());
}

#[test]
fn another_failing_remote_keeps_the_fetch_an_error() {
    let tmp = setup();
    let work = tmp.path().join("work");
    retag(&tmp.path().join("a.git"));
    sh(&work, &["remote", "add", "gone", "../missing.git"]);
    assert!(remote::fetch(&work).is_err());
}

#[test]
fn a_name_that_is_no_tag_is_refused() {
    let tmp = setup();
    let bad = tag_moves::MovedTag { remote: "origin".into(), tag: "a:b".into() };
    assert!(tag_moves::replace(&tmp.path().join("work"), &[bad]).is_err());
}
