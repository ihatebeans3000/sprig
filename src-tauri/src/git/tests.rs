//! Verifies the parsers by running real git in temporary repositories. Never touches a real working repository.

use super::diff::{self, DiffSource, LineKind};
use super::log::RefKind;
use super::runner::{git, Access};
use super::status::ChangeKind;
use super::{branch, log, ops, repo, status, worktrees};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Once;
use tempfile::TempDir;

static ENV: Once = Once::new();

/// Keeps the user's global git settings (signing, hooks, etc.) out of the tests.
fn isolate_env() {
    ENV.call_once(|| unsafe {
        std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
        std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
    });
}

fn sh(dir: &Path, args: &[&str]) {
    git(dir, args, Access::Write).unwrap_or_else(|e| panic!("git {args:?} failed: {}", e.message));
}

fn new_repo() -> (TempDir, PathBuf) {
    isolate_env();
    let tmp = TempDir::new().unwrap();
    let dir = tmp.path().join("repo");
    fs::create_dir(&dir).unwrap();
    sh(&dir, &["init", "-q", "-b", "main"]);
    sh(&dir, &["config", "user.name", "Tëster"]);
    sh(&dir, &["config", "user.email", "tester@example.com"]);
    sh(&dir, &["config", "commit.gpgsign", "false"]);
    (tmp, dir)
}

fn write(dir: &Path, rel: &str, content: &str) {
    let p = dir.join(rel);
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(p, content).unwrap();
}

fn commit_all(dir: &Path, msg: &str) {
    sh(dir, &["add", "-A"]);
    sh(dir, &["commit", "-q", "-m", msg]);
}

#[test]
fn unborn_repo_with_non_ascii_untracked_file() {
    let (_t, dir) = new_repo();
    write(&dir, "café folder/naïve file.txt", "héllo\n");

    let st = status::read(&dir).unwrap();
    assert!(st.head.unborn);
    assert_eq!(st.head.branch.as_deref(), Some("main"));
    assert!(st.staged.is_empty());
    assert_eq!(st.unstaged.len(), 1);
    assert_eq!(st.unstaged[0].path, "café folder/naïve file.txt");
    assert_eq!(st.unstaged[0].kind, ChangeKind::Untracked);

    // New file diff
    let d = diff::read(&dir, "café folder/naïve file.txt", None, DiffSource::Untracked).unwrap();
    assert!(d.new_file);
    assert_eq!(d.hunks[0].lines[0].text, "héllo");
    assert_eq!(d.hunks[0].lines[0].kind, LineKind::Add);

    // stage → unstage before the first commit
    ops::stage(&dir, &["café folder/naïve file.txt".into()]).unwrap();
    assert_eq!(status::read(&dir).unwrap().staged.len(), 1);
    ops::unstage(&dir, &["café folder/naïve file.txt".into()]).unwrap();
    let st = status::read(&dir).unwrap();
    assert!(st.staged.is_empty());
    assert_eq!(st.unstaged.len(), 1);

    // An empty repository has empty history
    assert!(log::read(&dir, 0, 50, false, None).unwrap().is_empty());
}

#[test]
fn commit_with_non_ascii_multiline_message() {
    let (_t, dir) = new_repo();
    write(&dir, "a.txt", "one\n");
    ops::stage(&dir, &["a.txt".into()]).unwrap();
    let oid = ops::commit(&dir, "First commit — café\n\nBody, second line — naïve", false).unwrap();
    assert_eq!(oid.len(), 40);

    let commits = log::read(&dir, 0, 10, false, None).unwrap();
    assert_eq!(commits.len(), 1);
    assert_eq!(commits[0].subject, "First commit — café");
    assert_eq!(commits[0].author_name, "Tëster");
    assert!(commits[0].parents.is_empty());
    assert!(commits[0].refs.iter().any(|r| r.name == "main" && r.kind == RefKind::Head));

    assert!(ops::commit(&dir, "   ", false).is_err());
}

#[test]
fn staged_and_unstaged_modification_and_no_newline() {
    let (_t, dir) = new_repo();
    write(&dir, "f.txt", "a\nb\nc\n");
    commit_all(&dir, "init");

    write(&dir, "f.txt", "a\nB\nc\n");
    sh(&dir, &["add", "f.txt"]);
    write(&dir, "f.txt", "a\nB\nc\nd"); // no trailing newline

    let st = status::read(&dir).unwrap();
    assert_eq!(st.staged.len(), 1);
    assert_eq!(st.unstaged.len(), 1);
    assert_eq!(st.staged[0].kind, ChangeKind::Modified);

    let staged = diff::read(&dir, "f.txt", None, DiffSource::Staged).unwrap();
    let lines = &staged.hunks[0].lines;
    assert!(lines.iter().any(|l| l.kind == LineKind::Del && l.text == "b" && l.old_no == Some(2)));
    assert!(lines.iter().any(|l| l.kind == LineKind::Add && l.text == "B" && l.new_no == Some(2)));

    let unstaged = diff::read(&dir, "f.txt", None, DiffSource::Unstaged).unwrap();
    let last = unstaged.hunks[0].lines.last().unwrap();
    assert_eq!(last.text, "d");
    assert!(last.no_newline);
}

#[test]
fn rename_is_detected_with_orig_path() {
    let (_t, dir) = new_repo();
    write(&dir, "old name.txt", "same content\nline2\nline3\n");
    commit_all(&dir, "init");
    sh(&dir, &["mv", "old name.txt", "new näme.txt"]);

    let st = status::read(&dir).unwrap();
    assert_eq!(st.staged.len(), 1);
    let f = &st.staged[0];
    assert_eq!(f.kind, ChangeKind::Renamed);
    assert_eq!(f.path, "new näme.txt");
    assert_eq!(f.orig_path.as_deref(), Some("old name.txt"));

    // A rename must be unstageable as a whole (both paths passed together)
    ops::unstage(&dir, &["new näme.txt".into(), "old name.txt".into()]).unwrap();
    let st = status::read(&dir).unwrap();
    assert!(st.staged.is_empty(), "still staged: {:?}", st.staged);
}

#[test]
fn deleted_file_shows_in_unstaged_and_stage_handles_it() {
    let (_t, dir) = new_repo();
    write(&dir, "gone.txt", "x\n");
    commit_all(&dir, "init");
    fs::remove_file(dir.join("gone.txt")).unwrap();

    let st = status::read(&dir).unwrap();
    assert_eq!(st.unstaged[0].kind, ChangeKind::Deleted);
    ops::stage(&dir, &["gone.txt".into()]).unwrap();
    let st = status::read(&dir).unwrap();
    assert_eq!(st.staged[0].kind, ChangeKind::Deleted);
    let d = diff::read(&dir, "gone.txt", None, DiffSource::Staged).unwrap();
    assert!(d.deleted_file);
}

#[test]
fn merge_conflict_is_listed_separately() {
    let (_t, dir) = new_repo();
    write(&dir, "c.txt", "base\n");
    commit_all(&dir, "base");
    sh(&dir, &["checkout", "-q", "-b", "feature"]);
    write(&dir, "c.txt", "feature\n");
    commit_all(&dir, "feature");
    sh(&dir, &["checkout", "-q", "main"]);
    write(&dir, "c.txt", "main\n");
    commit_all(&dir, "main");
    // Failing with a conflict is expected, so the exit code is ignored
    let _ = git(&dir, &["merge", "-q", "feature"], Access::Write);

    let st = status::read(&dir).unwrap();
    assert_eq!(st.conflicted.len(), 1);
    assert_eq!(st.conflicted[0].path, "c.txt");
    assert_eq!(st.conflicted[0].conflict.as_deref(), Some("UU"));

    // A conflicted file's diff is a combined diff (@@@, 2 prefix columns). The prefix must not leak into display text.
    let d = diff::read(&dir, "c.txt", None, DiffSource::Unstaged).unwrap();
    let lines: Vec<_> = d.hunks.iter().flat_map(|h| h.lines.iter()).collect();
    let marker = lines.iter().find(|l| l.text.starts_with("<<<<<<<")).expect("conflict marker line");
    assert_eq!(marker.kind, LineKind::Add);
    assert!(lines.iter().all(|l| !l.text.starts_with('+')), "prefix leaked into text: {lines:?}");
}

#[test]
fn detached_head() {
    let (_t, dir) = new_repo();
    write(&dir, "a.txt", "1\n");
    commit_all(&dir, "one");
    write(&dir, "a.txt", "2\n");
    commit_all(&dir, "two");
    sh(&dir, &["checkout", "-q", "--detach", "HEAD~1"]);

    let st = status::read(&dir).unwrap();
    assert!(st.head.detached);
    assert!(st.head.branch.is_none());
    assert!(st.head.oid.is_some());

    let commits = log::read(&dir, 0, 10, true, None).unwrap();
    assert_eq!(commits.len(), 2);
}

#[test]
fn log_pagination_and_branches() {
    let (_t, dir) = new_repo();
    for i in 0..5 {
        write(&dir, "n.txt", &format!("{i}\n"));
        commit_all(&dir, &format!("café commit {i}"));
    }
    sh(&dir, &["branch", "feature/café-branch"]);

    let page1 = log::read(&dir, 0, 2, false, None).unwrap();
    let page2 = log::read(&dir, 2, 2, false, None).unwrap();
    let page3 = log::read(&dir, 4, 2, false, None).unwrap();
    assert_eq!((page1.len(), page2.len(), page3.len()), (2, 2, 1));
    assert_eq!(page1[0].subject, "café commit 4");
    assert_eq!(page3[0].subject, "café commit 0");
    assert_eq!(page2[0].parents.len(), 1);

    let br = branch::read(&dir).unwrap();
    assert!(br.iter().any(|b| b.name == "main" && b.current && !b.remote));
    assert!(br.iter().any(|b| b.name == "feature/café-branch" && !b.current));
}

#[test]
fn linked_worktree_is_recognized() {
    let (tmp, dir) = new_repo();
    write(&dir, "a.txt", "1\n");
    commit_all(&dir, "one");
    let wt = tmp.path().join("work tree é");
    sh(&dir, &["worktree", "add", "-q", "-b", "wt-branch", wt.to_str().unwrap()]);

    let main_info = repo::open(&dir).unwrap();
    assert!(!main_info.is_linked_worktree);
    let list = worktrees::list(&dir).unwrap();
    assert_eq!(list.len(), 2);
    assert!(list[0].is_main && list[0].branch.as_deref() == Some("main"));
    assert!(!list[1].is_main && list[1].branch.as_deref() == Some("wt-branch") && list[1].path.ends_with("work tree é"));
    let wt_info = repo::open(&wt).unwrap();
    assert!(wt_info.is_linked_worktree);
    assert_eq!(wt_info.name, "work tree é");

    // Status and branch are read in the linked working tree too
    write(&wt, "b.txt", "new\n");
    let st = status::read(&wt).unwrap();
    assert_eq!(st.head.branch.as_deref(), Some("wt-branch"));
    assert_eq!(st.unstaged.len(), 1);
}

#[test]
fn not_a_repo_is_an_error() {
    isolate_env();
    let tmp = TempDir::new().unwrap();
    let err = repo::open(tmp.path()).unwrap_err();
    assert!(err.message.ends_with("isn't a git repository. Open a folder that has one, or clone one."), "{}", err.message);
}

#[test]
fn huge_diff_is_truncated_by_lines() {
    let (_t, dir) = new_repo();
    write(&dir, "big.txt", "");
    commit_all(&dir, "empty");
    let body: String = (0..12_000).map(|i| format!("line {i}\n")).collect();
    write(&dir, "big.txt", &body);
    let d = diff::read(&dir, "big.txt", None, DiffSource::Unstaged).unwrap();
    assert!(d.truncated);
    let lines: usize = d.hunks.iter().map(|h| h.lines.len()).sum();
    assert!(lines <= 5_000, "{lines}");
}

#[test]
fn commit_details_for_rename_merge_and_root() {
    use super::show;
    let (_t, dir) = new_repo();
    write(&dir, "a.txt", "1\n2\n3\n");
    commit_all(&dir, "root commit — café");
    let root_oid = git(&dir, &["rev-parse", "HEAD"], Access::Read).unwrap().text().trim().to_string();

    // First commit: one added file, diff is a new file
    let files = show::files(&dir, &root_oid).unwrap();
    assert_eq!(files.len(), 1);
    assert_eq!(files[0].kind, ChangeKind::Added);
    assert!(show::file_diff(&dir, &root_oid, "a.txt", None, Default::default()).unwrap().new_file);

    // Rename commit
    std::fs::create_dir_all(dir.join("naïve folder")).unwrap();
    sh(&dir, &["mv", "a.txt", "naïve folder/b.txt"]);
    sh(&dir, &["commit", "-q", "-m", "rename"]);
    let files = show::files(&dir, "HEAD").unwrap_or_default();
    assert!(files.is_empty(), "ref names like HEAD are rejected");
    let oid = git(&dir, &["rev-parse", "HEAD"], Access::Read).unwrap().text().trim().to_string();
    let files = show::files(&dir, &oid).unwrap();
    assert_eq!(files[0].kind, ChangeKind::Renamed);
    assert_eq!(files[0].path, "naïve folder/b.txt");
    assert_eq!(files[0].orig_path.as_deref(), Some("a.txt"));

    // Merge commit is compared with the first parent: only files brought in by the merge show
    sh(&dir, &["checkout", "-q", "-b", "side"]);
    write(&dir, "side.txt", "s\n");
    commit_all(&dir, "side");
    sh(&dir, &["checkout", "-q", "main"]);
    write(&dir, "main.txt", "m\n");
    commit_all(&dir, "main");
    sh(&dir, &["merge", "-q", "--no-ff", "-m", "Merge side", "side"]);
    let merge = git(&dir, &["rev-parse", "HEAD"], Access::Read).unwrap().text().trim().to_string();
    let files = show::files(&dir, &merge).unwrap();
    assert_eq!(files.iter().map(|f| f.path.as_str()).collect::<Vec<_>>(), vec!["side.txt"]);
    assert_eq!(show::message(&dir, &merge).unwrap(), "Merge side");

    // History of a given branch
    let side_log = log::read(&dir, 0, 10, false, Some("side")).unwrap();
    assert_eq!(side_log[0].subject, "side");
    assert!(log::read(&dir, 0, 10, false, Some("--all")).is_err());
}

#[test]
fn email_hash_matches_gravatar_rule() {
    // Example from the Gravatar docs: "MyEmailAddress@example.com " → lowercase, trim, then SHA-256
    assert_eq!(
        crate::commands::email_hash(" MyEmailAddress@example.com ".into()),
        "84059b07d4be67b806386c0aad8070a23f18836bbaae342275dc0a83414c32ee"
    );
}

#[test]
fn hidden_branches_are_left_out_of_all_branches() {
    let (_t, dir) = new_repo();
    write(&dir, "a.txt", "1\n");
    commit_all(&dir, "base");
    sh(&dir, &["checkout", "-q", "-b", "keep"]);
    write(&dir, "k.txt", "k\n");
    commit_all(&dir, "on keep");
    sh(&dir, &["checkout", "-q", "-b", "tmp/hide-me", "main"]);
    write(&dir, "h.txt", "h\n");
    commit_all(&dir, "on hidden");
    sh(&dir, &["checkout", "-q", "main"]);
    let subjects = |hidden: &[String]| -> Vec<String> {
        log::read_hiding(&dir, 0, 50, true, None, None, hidden, false).unwrap().into_iter().map(|c| c.subject).collect()
    };
    assert!(subjects(&[]).contains(&"on hidden".to_string()));
    let hidden = subjects(&["refs/heads/tmp/*".to_string()]);
    assert!(!hidden.contains(&"on hidden".to_string()) && hidden.contains(&"on keep".to_string()));
    let exact = subjects(&["refs/heads/keep".to_string(), "--all".to_string()]);
    assert!(!exact.contains(&"on keep".to_string()), "invalid patterns are ignored, valid ones still apply");
}

#[test]
fn date_order_interleaves_branches_and_topo_order_keeps_them_together() {
    isolate_env();
    use std::process::Command;
    let (_tmp, dir) = new_repo();
    let commit_at = |msg: &str, secs: u64| {
        write(&dir, "f.txt", msg);
        let ok = Command::new("git").current_dir(&dir).args(["commit", "-qam", msg])
            .env("GIT_AUTHOR_DATE", format!("@{secs} +0000")).env("GIT_COMMITTER_DATE", format!("@{secs} +0000"))
            .status().unwrap().success();
        assert!(ok, "commit {msg}");
    };
    write(&dir, "f.txt", "base");
    sh(&dir, &["add", "-A"]);
    commit_at("base", 1_000);
    sh(&dir, &["switch", "-q", "-c", "side"]);
    commit_at("side 1", 2_000);
    sh(&dir, &["switch", "-q", "main"]);
    commit_at("main 1", 3_000);
    sh(&dir, &["switch", "-q", "side"]);
    commit_at("side 2", 4_000);
    let subjects = |topo: bool| log::read_hiding(&dir, 0, 50, true, None, None, &[], topo).unwrap().into_iter().map(|c| c.subject).collect::<Vec<_>>();
    assert_eq!(subjects(false), ["side 2", "main 1", "side 1", "base"], "by time");
    let topo = subjects(true);
    let (s1, s2) = (topo.iter().position(|s| s == "side 1").unwrap(), topo.iter().position(|s| s == "side 2").unwrap());
    assert_eq!(s1, s2 + 1, "the side branch's commits stay together: {topo:?}");
    assert_eq!(topo.last().map(String::as_str), Some("base"));
}
