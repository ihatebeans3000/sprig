//! Finishing a real merge conflict the way the conflict editor does: read, start over, save the resolved text, stage.

use super::conflict::{resolve_text, restart};
use super::runner::{git, Access};
use crate::workfile;
use std::fs;
use std::path::Path;
use std::sync::Once;
use tempfile::TempDir;

static ENV: Once = Once::new();

fn sh(d: &Path, args: &[&str]) {
    git(d, args, Access::Write).unwrap_or_else(|e| panic!("git {args:?}: {}", e.message));
}

/// A repo stopped in a merge with a.txt conflicted. eol: the line ending the file uses.
fn conflicted(eol: &str) -> TempDir {
    ENV.call_once(|| unsafe {
        std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
        std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
    });
    let tmp = TempDir::new().unwrap();
    let d = tmp.path();
    for a in [&["init", "-q", "-b", "main"][..], &["config", "user.name", "T"], &["config", "user.email", "t@example.com"], &["config", "core.autocrlf", "false"]] {
        sh(d, a);
    }
    let text = |mid: &str| ["1", mid, "3", ""].join(eol);
    let commit = |body: String, msg: &str| { fs::write(d.join("a.txt"), body).unwrap(); sh(d, &["commit", "-q", "-am", msg]); };
    fs::write(d.join("a.txt"), text("2")).unwrap();
    sh(d, &["add", "-A"]);
    sh(d, &["commit", "-q", "-m", "base"]);
    sh(d, &["checkout", "-q", "-b", "topic"]);
    commit(text("two-topic"), "topic");
    sh(d, &["checkout", "-q", "main"]);
    commit(text("two-main"), "main");
    assert!(git(d, &["merge", "topic"], Access::Write).is_err(), "the merge should stop at a conflict");
    tmp
}

fn resolve_as(d: &Path, edit: impl Fn(&str) -> String) -> Result<(), String> {
    let shown = workfile::read(d, "a.txt").unwrap();
    let text = edit(shown.text.as_deref().unwrap());
    resolve_text(d, "a.txt", &text, &shown.hash, &shown.line_ending, shown.bom).map_err(|e| e.message)
}

fn without_markers(text: &str) -> String {
    text.lines().filter(|l| !l.starts_with("<<<<<<<") && !l.starts_with("=======") && !l.starts_with(">>>>>>>")).map(|l| format!("{l}\n")).collect()
}

#[test]
fn saves_and_stages_the_resolved_text() {
    let tmp = conflicted("\n");
    let d = tmp.path();
    assert!(resolve_as(d, |t| t.to_string()).is_err(), "markers left: refused");
    resolve_as(d, without_markers).unwrap();
    assert_eq!(fs::read_to_string(d.join("a.txt")).unwrap(), "1\ntwo-main\ntwo-topic\n3\n");
    let status = git(d, &["status", "--porcelain"], Access::Read).unwrap().text();
    assert!(status.starts_with("M  a.txt"), "resolved and staged: {status:?}");
}

#[test]
fn keeps_crlf_line_endings() {
    let tmp = conflicted("\r\n");
    let d = tmp.path();
    resolve_as(d, without_markers).unwrap();
    assert_eq!(fs::read(d.join("a.txt")).unwrap(), b"1\r\ntwo-main\r\ntwo-topic\r\n3\r\n");
}

#[test]
fn starts_over_from_git_markers() {
    let tmp = conflicted("\n");
    let d = tmp.path();
    fs::write(d.join("a.txt"), "half edited\n").unwrap();
    restart(d, "a.txt").unwrap();
    assert!(super::conflict::has_markers(&fs::read_to_string(d.join("a.txt")).unwrap()), "markers are back");
}
