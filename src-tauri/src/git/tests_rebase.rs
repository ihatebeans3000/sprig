//! Interactive rebase and rebase-onto against real git, in a repository whose path has spaces and non-ASCII
//! characters (the exec and sequence-editor lines run through a shell).

use super::rebase::{onto, plan, rewrite, Action, Outcome, Step};
use super::runner::{git, Access};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Once;
use tempfile::TempDir;

static ENV: Once = Once::new();

fn sh(d: &Path, args: &[&str]) -> String {
    git(d, args, Access::Write).unwrap_or_else(|e| panic!("git {args:?}: {}", e.message)).text().trim().to_string()
}

/// A repo with commits A (a.txt), B (b.txt), C (c.txt), D (d.txt) on main. Returns (tmp, repo path, [A, B, C, D]).
fn repo() -> (TempDir, PathBuf, Vec<String>) {
    ENV.call_once(|| unsafe {
        std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
        std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
    });
    let tmp = TempDir::new().unwrap();
    let d = tmp.path().join("work tree é");
    fs::create_dir_all(&d).unwrap();
    for a in [&["init", "-q", "-b", "main"][..], &["config", "user.name", "T"], &["config", "user.email", "t@example.com"]] {
        sh(&d, a);
    }
    let oids = ["A", "B", "C", "D"].iter().map(|n| {
        fs::write(d.join(format!("{}.txt", n.to_lowercase())), format!("{n}\n")).unwrap();
        sh(&d, &["add", "-A"]);
        sh(&d, &["commit", "-q", "-m", n]);
        sh(&d, &["rev-parse", "HEAD"])
    }).collect();
    (tmp, d, oids)
}

fn subjects(d: &Path) -> Vec<String> {
    sh(d, &["log", "--reverse", "--format=%s"]).lines().map(str::to_string).collect()
}

fn step(oid: &str, action: Action, message: Option<&str>) -> Step {
    Step { oid: oid.to_string(), action, message: message.map(str::to_string) }
}

#[test]
fn plans_from_a_commit_to_head() {
    let (_t, d, o) = repo();
    let p = plan(&d, &o[1]).unwrap();
    assert_eq!(p.base.as_deref(), Some(o[0].as_str()));
    assert_eq!(p.commits.iter().map(|c| c.subject.as_str()).collect::<Vec<_>>(), ["B", "C", "D"]);
    assert!(!p.is_pushed);
}

#[test]
fn reorders_squashes_fixes_up_and_drops() {
    let (_t, d, o) = repo();
    let p = plan(&d, &o[1]).unwrap();
    let steps = [step(&o[3], Action::Pick, None), step(&o[1], Action::Pick, None), step(&o[2], Action::Squash, Some("B and C"))];
    assert_eq!(rewrite(&d, &p, &steps).unwrap(), Outcome::Done);
    assert_eq!(subjects(&d), ["A", "D", "B and C"]);
    assert!(d.join("c.txt").exists(), "the squashed change is kept");
    let p = plan(&d, &sh(&d, &["rev-parse", "HEAD~1"])).unwrap();
    let steps = [step(&p.commits[0].oid, Action::Drop, None), step(&p.commits[1].oid, Action::Pick, None)];
    assert_eq!(rewrite(&d, &p, &steps).unwrap(), Outcome::Done);
    assert_eq!(subjects(&d), ["A", "B and C"]);
    assert!(!d.join("d.txt").exists(), "the dropped commit's file is gone");
}

#[test]
fn rewords_with_quotes_newlines_and_hash_lines() {
    let (_t, d, o) = repo();
    let p = plan(&d, &o[2]).unwrap();
    let message = "It's \"quoted\" & $HOME\n\n# not a comment\nsecond line";
    let steps = [step(&o[2], Action::Reword, Some(message)), step(&o[3], Action::Fixup, None)];
    assert_eq!(rewrite(&d, &p, &steps).unwrap(), Outcome::Done);
    assert_eq!(sh(&d, &["log", "-1", "--format=%B"]), message);
    assert_eq!(subjects(&d).len(), 3, "D was folded into C");
}

#[test]
fn stops_at_a_conflict_and_abort_restores_everything() {
    let (_t, d, o) = repo();
    fs::write(d.join("a.txt"), "B edits a\n").unwrap();
    sh(&d, &["commit", "-q", "-am", "E"]);
    fs::write(d.join("a.txt"), "F edits a\n").unwrap();
    sh(&d, &["commit", "-q", "-am", "F"]);
    let head = sh(&d, &["rev-parse", "HEAD"]);
    fs::write(d.join("b.txt"), "local edit\n").unwrap();
    let p = plan(&d, &o[1]).unwrap();
    let mut steps: Vec<Step> = p.commits.iter().map(|c| step(&c.oid, Action::Pick, None)).collect();
    steps.swap(3, 4);
    assert_eq!(rewrite(&d, &p, &steps).unwrap(), Outcome::Stopped);
    sh(&d, &["rebase", "--abort"]);
    assert_eq!(sh(&d, &["rev-parse", "HEAD"]), head);
    assert_eq!(fs::read_to_string(d.join("b.txt")).unwrap(), "local edit\n", "autostash brought the local edit back");
}

#[test]
fn refuses_bad_steps_and_a_changed_branch() {
    let (_t, d, o) = repo();
    let p = plan(&d, &o[1]).unwrap();
    let squash_first = [step(&o[1], Action::Squash, Some("x")), step(&o[2], Action::Pick, None), step(&o[3], Action::Pick, None)];
    assert!(rewrite(&d, &p, &squash_first).is_err());
    let all_dropped: Vec<Step> = o[1..].iter().map(|x| step(x, Action::Drop, None)).collect();
    assert!(rewrite(&d, &p, &all_dropped).is_err());
    fs::write(d.join("e.txt"), "E\n").unwrap();
    sh(&d, &["add", "-A"]);
    sh(&d, &["commit", "-q", "-m", "E"]);
    let stale: Vec<Step> = o[1..].iter().map(|x| step(x, Action::Pick, None)).collect();
    assert!(rewrite(&d, &p, &stale).is_err(), "a new commit appeared since the plan");
}

#[test]
fn rebases_the_branch_onto_another() {
    let (_t, d, o) = repo();
    sh(&d, &["checkout", "-q", "-b", "topic", &o[1]]);
    fs::write(d.join("t.txt"), "T\n").unwrap();
    sh(&d, &["add", "-A"]);
    sh(&d, &["commit", "-q", "-m", "T"]);
    assert_eq!(onto(&d, "main").unwrap(), Outcome::Done);
    assert_eq!(subjects(&d), ["A", "B", "C", "D", "T"]);
}
