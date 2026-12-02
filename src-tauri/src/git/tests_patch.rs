//! Applying patch files against real git in temporary repositories.
use super::patch;
use super::runner::{git, Access};
use std::fs;
use std::path::Path;
use std::sync::Once;
use tempfile::TempDir;

static ENV: Once = Once::new();

fn sh(d: &Path, args: &[&str]) -> String {
    git(d, args, Access::Write).unwrap_or_else(|e| panic!("git {args:?}: {}", e.message)).text()
}

/// a.txt "1 2 3" committed; returns (tmp, repo).
fn repo() -> (TempDir, std::path::PathBuf) {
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
    fs::write(d.join("a.txt"), "1\n2\n3\n").unwrap();
    sh(&d, &["add", "-A"]);
    sh(&d, &["commit", "-q", "-m", "first"]);
    (tmp, d)
}

/// A commit changing line 2 to `line`, saved as a format-patch mail and as a plain diff; the repo goes back to before it.
fn make_patches(d: &Path, line: &str) -> (String, String) {
    fs::write(d.join("a.txt"), format!("1\n{line}\n3\n")).unwrap();
    sh(d, &["commit", "-q", "-am", "change line 2"]);
    let mail = d.parent().unwrap().join("change.patch");
    let diff = d.parent().unwrap().join("change.diff");
    fs::write(&mail, sh(d, &["format-patch", "-1", "--stdout"])).unwrap();
    fs::write(&diff, sh(d, &["diff", "HEAD~1", "HEAD"])).unwrap();
    sh(d, &["reset", "-q", "--hard", "HEAD~1"]);
    (mail.to_string_lossy().into_owned(), diff.to_string_lossy().into_owned())
}

#[test]
fn inspect_and_apply_three_ways() {
    let (_t, d) = repo();
    let (mail, diff) = make_patches(&d, "two");
    let info = patch::inspect(&d, &mail).unwrap();
    assert_eq!((info.files.clone(), info.commits), (vec!["a.txt".to_string()], 1));
    assert_eq!(patch::inspect(&d, &diff).unwrap().commits, 0, "a plain diff has no commits");
    patch::apply(&d, &diff, "worktree", false).unwrap();
    assert_eq!(sh(&d, &["status", "--porcelain"]), " M a.txt\n", "changed, not staged");
    sh(&d, &["checkout", "-q", "--", "a.txt"]);
    patch::apply(&d, &diff, "index", false).unwrap();
    assert_eq!(sh(&d, &["status", "--porcelain"]), "M  a.txt\n", "changed and staged");
    sh(&d, &["reset", "-q", "--hard"]);
    patch::apply(&d, &mail, "commits", false).unwrap();
    assert_eq!(sh(&d, &["log", "-1", "--format=%s"]).trim(), "change line 2", "committed with its message");
}

#[test]
fn a_patch_that_doesnt_fit_changes_nothing_or_leaves_conflicts_with_three_way() {
    let (_t, d) = repo();
    let (mail, diff) = make_patches(&d, "two");
    fs::write(d.join("a.txt"), "1\nTWO here\n3\n").unwrap();
    sh(&d, &["commit", "-q", "-am", "line 2 differs here"]);
    assert!(patch::apply(&d, &diff, "worktree", false).is_err());
    assert_eq!(sh(&d, &["status", "--porcelain"]), "", "nothing changed");
    assert!(patch::apply(&d, &mail, "commits", false).is_err());
    assert!(!d.join(".git/rebase-apply").exists(), "no git am left in progress");
    let out = patch::apply(&d, &diff, "worktree", true).unwrap();
    assert_eq!(out.conflicts, ["a.txt"]);
    assert!(fs::read_to_string(d.join("a.txt")).unwrap().contains("<<<<<<<"));
    assert!(patch::apply(&d, &diff, "sideways", false).is_err());
}

#[test]
fn commits_from_a_patch_wait_for_a_merge_in_progress_and_leave_it_alone() {
    let (_t, d) = repo();
    let (mail, _diff) = make_patches(&d, "two");
    sh(&d, &["switch", "-q", "-c", "side"]);
    fs::write(d.join("a.txt"), "1\nside\n3\n").unwrap();
    sh(&d, &["commit", "-q", "-am", "side"]);
    sh(&d, &["switch", "-q", "main"]);
    fs::write(d.join("a.txt"), "1\nmain\n3\n").unwrap();
    sh(&d, &["commit", "-q", "-am", "main"]);
    assert!(git(&d, &["merge", "side"], Access::Write).is_err(), "a conflict, the merge stays in progress");
    let err = patch::apply(&d, &mail, "commits", false).unwrap_err();
    assert!(err.message.contains("in progress"), "{}", err.message);
    assert!(d.join(".git/MERGE_HEAD").exists(), "the user's merge wasn't aborted");
}
