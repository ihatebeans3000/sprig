//! Git Flow against real git in temporary repositories.
use super::flow::{self, FinishOptions, FlowConfig};
use super::runner::{git, Access};
use super::worktree;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Once;
use tempfile::TempDir;

static ENV: Once = Once::new();

fn sh(d: &Path, args: &[&str]) -> String {
    git(d, args, Access::Write).unwrap_or_else(|e| panic!("git {args:?}: {}", e.message)).text()
}

fn commit(d: &Path, file: &str, body: &str) {
    fs::write(d.join(file), body).unwrap();
    sh(d, &["add", "-A"]);
    sh(d, &["commit", "-q", "-m", &format!("{file}: {body}")]);
}

fn set_up() -> (TempDir, PathBuf, FlowConfig) {
    ENV.call_once(|| unsafe {
        std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
        std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
    });
    let tmp = TempDir::new().unwrap();
    let d = tmp.path().join("r");
    fs::create_dir_all(&d).unwrap();
    for a in [&["init", "-q", "-b", "main"][..], &["config", "user.name", "T"], &["config", "user.email", "t@example.com"]] {
        sh(&d, a);
    }
    commit(&d, "app.txt", "1\n");
    let c = FlowConfig { main: "main".into(), develop: "develop".into(), feature: "feature/".into(), release: "release/".into(), hotfix: "hotfix/".into(), version_tag: "v".into() };
    flow::init(&d, &c).unwrap();
    (tmp, d, c)
}

const KEEP_TAGGING: fn() -> FinishOptions = || FinishOptions { tag_message: "Release".into(), delete_branch: true, no_ff: true, rebase: false };
fn current(d: &Path) -> String {
    sh(d, &["rev-parse", "--abbrev-ref", "HEAD"]).trim().to_string()
}
fn parents(d: &Path, rev: &str) -> usize {
    sh(d, &["rev-list", "--parents", "-n", "1", rev]).split_whitespace().count() - 1
}

#[test]
fn set_up_then_a_feature_round_trip() {
    let (_t, d, c) = set_up();
    assert_eq!(flow::read(&d).unwrap(), Some(c.clone()));
    assert!(sh(&d, &["branch", "--list", "develop"]).contains("develop"), "develop made off main");
    assert_eq!(flow::start(&d, "feature", "login", None).unwrap(), "feature/login");
    commit(&d, "login.txt", "1\n");
    let out = flow::finish(&d, "feature/login", &KEEP_TAGGING()).unwrap();
    assert_eq!((out.merged_into, out.tag, out.deleted), (vec!["develop".to_string()], None, true));
    assert_eq!(current(&d), "develop");
    assert_eq!(parents(&d, "develop"), 2, "always a merge commit");
    assert!(sh(&d, &["branch", "--list", "feature/login"]).trim().is_empty());
}

#[test]
fn a_release_goes_into_main_with_a_tag_and_back_into_develop() {
    let (_t, d, _c) = set_up();
    sh(&d, &["switch", "-q", "develop"]);
    commit(&d, "feature.txt", "done\n");
    flow::start(&d, "release", "1.0", None).unwrap();
    commit(&d, "version.txt", "1.0\n");
    let out = flow::finish(&d, "release/1.0", &KEEP_TAGGING()).unwrap();
    assert_eq!(out.merged_into, ["main", "develop"]);
    assert_eq!(out.tag.as_deref(), Some("v1.0"));
    assert_eq!(sh(&d, &["rev-parse", "v1.0^{commit}"]), sh(&d, &["rev-parse", "main"]), "the tag is on main");
    assert!(d.join("feature.txt").exists() && d.join("version.txt").exists());
}

#[test]
fn a_hotfix_that_conflicts_with_develop_finishes_after_the_conflict_is_resolved() {
    let (_t, d, _c) = set_up();
    sh(&d, &["switch", "-q", "develop"]);
    commit(&d, "app.txt", "develop's line\n");
    flow::start(&d, "hotfix", "1.0.1", None).unwrap();
    commit(&d, "app.txt", "hotfix's line\n");
    let err = flow::finish(&d, "hotfix/1.0.1", &KEEP_TAGGING()).unwrap_err();
    assert!(err.message.contains("into develop stopped at a conflict"), "{}", err.message);
    assert!(flow::finish(&d, "hotfix/1.0.1", &KEEP_TAGGING()).is_err(), "not while the merge is in progress");
    fs::write(d.join("app.txt"), "both lines\n").unwrap();
    sh(&d, &["add", "app.txt"]);
    worktree::continue_operation(&d).unwrap();
    let out = flow::finish(&d, "hotfix/1.0.1", &KEEP_TAGGING()).unwrap();
    assert!(out.merged_into.is_empty() && out.tag.is_none(), "main, the tag and develop were done already");
    assert!(out.deleted);
    assert!(!sh(&d, &["tag", "--list", "v1.0.1"]).trim().is_empty());
}

#[test]
fn a_hotfix_goes_into_the_open_release_instead_of_develop() {
    let (_t, d, c) = set_up();
    flow::start(&d, "release", "1.1", None).unwrap();
    flow::start(&d, "hotfix", "1.0.1", None).unwrap();
    commit(&d, "fix.txt", "fixed\n");
    assert_eq!(flow::back_merge_target(&d, &c, "hotfix").unwrap(), "release/1.1");
    assert_eq!(flow::back_merge_target(&d, &c, "release").unwrap(), "develop");
    let out = flow::finish(&d, "hotfix/1.0.1", &KEEP_TAGGING()).unwrap();
    assert_eq!(out.merged_into, ["main", "release/1.1"]);
    assert_eq!(current(&d), "release/1.1");
    assert!(sh(&d, &["ls-tree", "--name-only", "develop"]).lines().all(|f| f != "fix.txt"), "develop gets it with the release");
    assert!(out.deleted);
}

#[test]
fn with_several_open_releases_a_hotfix_goes_into_develop() {
    let (_t, d, c) = set_up();
    flow::start(&d, "release", "1.1", None).unwrap();
    flow::start(&d, "release", "1.2", None).unwrap();
    sh(&d, &["branch", "release-notes", "main"]);
    assert_eq!(flow::back_merge_target(&d, &c, "hotfix").unwrap(), "develop");
    sh(&d, &["switch", "-q", "main"]);
    sh(&d, &["branch", "-D", "release/1.2"]);
    assert_eq!(flow::back_merge_target(&d, &c, "hotfix").unwrap(), "release/1.1", "release-notes isn't a release branch");
}

#[test]
fn finish_refuses_changes_in_the_way_and_other_branches() {
    let (_t, d, _c) = set_up();
    flow::start(&d, "feature", "x", None).unwrap();
    fs::write(d.join("app.txt"), "uncommitted\n").unwrap();
    assert!(flow::finish(&d, "feature/x", &KEEP_TAGGING()).is_err());
    assert!(flow::finish(&d, "main", &KEEP_TAGGING()).is_err());
    assert!(flow::start(&d, "chore", "x", None).is_err());
    let bad = FlowConfig { feature: "feature".into(), ..flow::read(&d).unwrap().unwrap() };
    assert!(flow::init(&d, &bad).is_err(), "a prefix ends with /");
}

#[test]
fn a_feature_rebased_before_merging_fast_forwards_develop() {
    let (_t, d, _c) = set_up();
    flow::start(&d, "feature", "straight", Some("main")).unwrap();
    commit(&d, "straight.txt", "1\n");
    sh(&d, &["switch", "-q", "develop"]);
    commit(&d, "develop.txt", "moved on\n");
    let options = FinishOptions { tag_message: String::new(), delete_branch: false, no_ff: false, rebase: true };
    flow::finish(&d, "feature/straight", &options).unwrap();
    assert_eq!(parents(&d, "develop"), 1, "replayed on develop, then fast-forwarded: no merge commit");
    assert!(d.join("straight.txt").exists() && d.join("develop.txt").exists());
    assert!(!sh(&d, &["branch", "--list", "feature/straight"]).trim().is_empty(), "kept when asked to");
}

#[test]
fn a_pushed_feature_with_newer_commits_is_still_deleted_after_finishing() {
    let (tmp, d, _c) = set_up();
    let bare = tmp.path().join("origin.git");
    fs::create_dir_all(&bare).unwrap();
    sh(&bare, &["init", "-q", "--bare", "-b", "main"]);
    sh(&d, &["remote", "add", "origin", bare.to_str().unwrap()]);
    flow::start(&d, "feature", "shared", None).unwrap();
    commit(&d, "shared.txt", "1\n");
    sh(&d, &["push", "-q", "-u", "origin", "feature/shared"]);
    commit(&d, "shared.txt", "2, not pushed\n");
    let out = flow::finish(&d, "feature/shared", &KEEP_TAGGING()).unwrap();
    assert!(out.deleted);
    // And once more with a rebase first, which rewrites the pushed commits.
    flow::start(&d, "feature", "rebased", None).unwrap();
    commit(&d, "rebased.txt", "1\n");
    sh(&d, &["push", "-q", "-u", "origin", "feature/rebased"]);
    sh(&d, &["switch", "-q", "develop"]);
    commit(&d, "develop.txt", "moved on\n");
    let rebase = FinishOptions { rebase: true, ..KEEP_TAGGING() };
    assert!(flow::finish(&d, "feature/rebased", &rebase).unwrap().deleted);
}
