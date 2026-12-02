//! Switching with uncommitted changes in the way, and applying a stash that conflicts. Real git in temporary repos.

use super::runner::{git, Access};
use super::stash;
use super::switch::{self, Target};
use std::fs;
use std::path::Path;
use std::sync::Once;
use tempfile::TempDir;

static ENV: Once = Once::new();
const FILE: &str = "caf\u{e9} \u{fc}.txt";

fn sh(d: &Path, args: &[&str]) -> String {
    git(d, args, Access::Write).unwrap_or_else(|e| panic!("git {args:?}: {}", e.message)).text()
}

fn put(d: &Path, rel: &str, body: &str) {
    fs::write(d.join(rel), body).unwrap();
}

/// main and topic differ in FILE; topic also adds new.txt. Checked out: main.
fn two_branches() -> TempDir {
    ENV.call_once(|| unsafe {
        std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
        std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
    });
    let tmp = TempDir::new().unwrap();
    let d = tmp.path();
    for a in [&["init", "-q", "-b", "main"][..], &["config", "user.name", "T"], &["config", "user.email", "t@example.com"]] {
        sh(d, a);
    }
    put(d, FILE, "1\n2\n3\n");
    put(d, "other.txt", "o\n");
    sh(d, &["add", "-A"]);
    sh(d, &["commit", "-q", "-m", "base"]);
    sh(d, &["switch", "-q", "-c", "topic"]);
    put(d, FILE, "1\ntwo on topic\n3\n");
    put(d, "new.txt", "from topic\n");
    sh(d, &["add", "-A"]);
    sh(d, &["commit", "-q", "-m", "topic"]);
    sh(d, &["switch", "-q", "main"]);
    tmp
}

const TOPIC: Target = Target::Branch { name: "topic", remote: false };

fn head(d: &Path) -> String {
    sh(d, &["rev-parse", "--abbrev-ref", "HEAD"]).trim().to_string()
}

fn short_status(d: &Path) -> String {
    sh(d, &["status", "--porcelain"])
}

#[test]
fn a_change_in_the_way_comes_back_as_blocked_with_the_file() {
    let tmp = two_branches();
    let d = tmp.path();
    put(d, FILE, "1\nmine\n3\n");
    let out = switch::switch(d, &TOPIC).unwrap();
    let blocked = out.blocked.expect("blocked");
    assert_eq!(blocked.files, [FILE]);
    assert!(!blocked.untracked);
    assert_eq!(head(d), "main", "nothing switched");
    let commit = sh(d, &["rev-parse", "topic"]);
    assert!(switch::switch(d, &Target::Commit(commit.trim())).unwrap().blocked.is_some(), "detached switch is guarded too");
}

#[test]
fn a_new_file_in_the_way_is_blocked_as_untracked() {
    let tmp = two_branches();
    let d = tmp.path();
    put(d, "new.txt", "mine\n");
    let blocked = switch::switch(d, &TOPIC).unwrap().blocked.expect("blocked");
    assert_eq!(blocked.files, ["new.txt"]);
    assert!(blocked.untracked);
}

#[test]
fn a_changed_file_and_a_new_file_in_the_way_need_new_files_stashed_too() {
    let tmp = two_branches();
    let d = tmp.path();
    put(d, FILE, "1\nmine\n3\n");
    put(d, "new.txt", "mine\n");
    let blocked = switch::switch(d, &TOPIC).unwrap().blocked.expect("blocked");
    assert_eq!(blocked.files, [FILE, "new.txt"]);
    assert!(blocked.untracked);
    switch::stash_and_switch(d, &TOPIC, "both", blocked.untracked).unwrap();
    assert_eq!(head(d), "topic");
}

#[test]
fn applying_a_stash_is_refused_while_other_conflicts_are_unresolved() {
    let tmp = two_branches();
    let d = tmp.path();
    put(d, "other.txt", "stashed\n");
    stash::save(d, "wip", false, &[]).unwrap();
    put(d, FILE, "1\ntwo on main\n3\n");
    sh(d, &["commit", "-q", "-am", "main"]);
    assert!(git(d, &["merge", "topic"], Access::Write).is_err(), "the merge stops at a conflict");
    let oid = stash::list(d).unwrap()[0].oid.clone();
    let err = stash::apply(d, &oid, true).unwrap_err().message;
    assert!(err.starts_with("Resolve the current conflicts first"), "{err}");
    assert_eq!(fs::read_to_string(d.join("other.txt")).unwrap(), "o\n", "nothing applied");
    assert_eq!(stash::list(d).unwrap().len(), 1);
}

#[test]
fn other_failures_stay_errors_and_a_clean_switch_is_not_blocked() {
    let tmp = two_branches();
    let d = tmp.path();
    assert!(switch::switch(d, &Target::Branch { name: "no-such-branch", remote: false }).is_err());
    assert_eq!(switch::switch(d, &TOPIC).unwrap().blocked, None);
    assert_eq!(head(d), "topic");
}

#[test]
fn stash_and_switch_then_pop_here_reports_the_conflict_and_keeps_the_stash() {
    let tmp = two_branches();
    let d = tmp.path();
    put(d, FILE, "1\nmine\n3\n");
    let oid = switch::stash_and_switch(d, &TOPIC, "Before switching to topic", false).unwrap();
    assert_eq!(head(d), "topic");
    assert_eq!(short_status(d), "", "the change went into the stash");
    let applied = stash::apply(d, &oid, true).unwrap();
    assert_eq!(applied.conflicts, [FILE]);
    assert_eq!(stash::index_of(d, &oid).unwrap(), 0, "git keeps the stash when popping conflicts");
}

#[test]
fn when_the_switch_still_fails_the_changes_come_back_staged_as_they_were() {
    let tmp = two_branches();
    let d = tmp.path();
    put(d, FILE, "1\nstaged\n3\n");
    sh(d, &["add", FILE]);
    put(d, "other.txt", "unstaged\n");
    let before = short_status(d);
    assert!(switch::stash_and_switch(d, &Target::Branch { name: "no-such-branch", remote: false }, "x", false).is_err());
    assert_eq!(short_status(d), before, "staged stays staged, unstaged stays unstaged");
    assert!(stash::list(d).unwrap().is_empty(), "the stash made for the switch is gone");
}

#[test]
fn a_clean_pop_has_no_conflicts_and_removes_the_stash() {
    let tmp = two_branches();
    let d = tmp.path();
    put(d, "other.txt", "changed\n");
    stash::save(d, "wip", false, &[]).unwrap();
    let oid = stash::list(d).unwrap()[0].oid.clone();
    assert!(stash::apply(d, &oid, true).unwrap().conflicts.is_empty());
    assert!(stash::list(d).unwrap().is_empty());
    assert!(stash::apply(d, &oid, true).is_err(), "a stash that is gone is an error");
}

#[test]
fn refuses_before_touching_anything_when_a_new_file_from_the_stash_exists() {
    let tmp = two_branches();
    let d = tmp.path();
    put(d, "other.txt", "changed\n");
    put(d, "notes.txt", "stashed\n");
    stash::save(d, "wip", true, &[]).unwrap();
    put(d, "notes.txt", "already here\n");
    let oid = stash::list(d).unwrap()[0].oid.clone();
    let err = stash::apply(d, &oid, true).unwrap_err().message;
    assert!(err.contains("notes.txt") && err.contains("Nothing was changed"), "{err}");
    assert_eq!(short_status(d), "?? notes.txt\n", "other.txt was not changed half way");
    assert_eq!(stash::list(d).unwrap().len(), 1);
}

#[test]
fn explains_when_uncommitted_changes_to_the_same_file_are_in_the_way() {
    let tmp = two_branches();
    let d = tmp.path();
    put(d, FILE, "1\nstashed\n3\n");
    stash::save(d, "wip", false, &[]).unwrap();
    put(d, FILE, "1\ndirty\n3\n");
    let oid = stash::list(d).unwrap()[0].oid.clone();
    let err = stash::apply(d, &oid, true).unwrap_err().message;
    assert!(err.starts_with(&format!("Your uncommitted changes to {FILE} would be overwritten")), "{err}");
    assert_eq!(stash::list(d).unwrap().len(), 1);
}

#[test]
fn json_shapes_match_the_app() {
    let blocked = switch::SwitchOutcome { blocked: switch::blocked_by("error: Your local changes to the following files would be overwritten by checkout:\n\ta b.txt\nAborting") };
    assert_eq!(serde_json::to_value(&blocked).unwrap(), serde_json::json!({ "blocked": { "files": ["a b.txt"], "untracked": false } }));
    let clean = switch::SwitchOutcome { blocked: None };
    assert_eq!(serde_json::to_value(&clean).unwrap(), serde_json::json!({ "blocked": null }));
    let applied = stash::Applied { conflicts: vec!["a.txt".into()] };
    assert_eq!(serde_json::to_value(&applied).unwrap(), serde_json::json!({ "conflicts": ["a.txt"] }));
}

#[test]
fn discarding_the_changes_in_the_way_switches() {
    let tmp = two_branches();
    let d = tmp.path();
    put(d, FILE, "1\nmine\n3\n");
    put(d, "new.txt", "mine, not yet added\n");
    sh(d, &["add", "other.txt"]);
    let blocked = switch::switch(d, &TOPIC).unwrap().blocked.expect("blocked");
    switch::discard_and_switch(d, &TOPIC, &blocked.files).unwrap();
    assert_eq!(head(d), "topic");
    assert_eq!(fs::read_to_string(d.join(FILE)).unwrap(), "1\ntwo on topic\n3\n");
    assert_eq!(fs::read_to_string(d.join("new.txt")).unwrap(), "from topic\n", "the new file in the way was overwritten");
    assert_eq!(short_status(d), "", "nothing left over");
}
