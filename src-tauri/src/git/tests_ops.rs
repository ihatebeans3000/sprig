//! Tests for operations that change the repository. Uses only temporary repositories and a local bare remote.

use super::diff::{self, DiffSource};
use super::runner::{git, Access};
use super::status::ChangeKind;
use super::worktree::{HunkAction, Operation, Side};
use super::{config, history, log, range, refs, remote, stash, status, worktree};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Once;
use tempfile::TempDir;

static ENV: Once = Once::new();

fn isolate_env() {
    ENV.call_once(|| unsafe {
        std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
        std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
    });
}

fn sh(dir: &Path, args: &[&str]) {
    git(dir, args, Access::Write).unwrap_or_else(|e| panic!("git {args:?}: {}", e.message));
}

fn init(dir: &Path) {
    fs::create_dir_all(dir).unwrap();
    sh(dir, &["init", "-q", "-b", "main"]);
    sh(dir, &["config", "user.name", "T"]);
    sh(dir, &["config", "user.email", "t@example.com"]);
    sh(dir, &["config", "commit.gpgsign", "false"]);
}

fn write(dir: &Path, rel: &str, content: &str) {
    fs::write(dir.join(rel), content).unwrap();
}

fn commit_all(dir: &Path, msg: &str) {
    sh(dir, &["add", "-A"]);
    sh(dir, &["commit", "-q", "-m", msg]);
}

fn head(dir: &Path) -> String {
    git(dir, &["rev-parse", "HEAD"], Access::Read).unwrap().text().trim().to_string()
}

/// Creates a bare remote plus two clones.
fn with_remote() -> (TempDir, PathBuf, PathBuf) {
    isolate_env();
    let tmp = TempDir::new().unwrap();
    let bare = tmp.path().join("origin.git");
    fs::create_dir_all(&bare).unwrap();
    sh(&bare, &["init", "-q", "--bare", "-b", "main"]);
    let a = tmp.path().join("a");
    init(&a);
    write(&a, "f.txt", "1\n");
    commit_all(&a, "init");
    sh(&a, &["remote", "add", "origin", bare.to_str().unwrap()]);
    // Push main to the remote first but don't set upstream (tests that push sets it).
    sh(&a, &["push", "-q", "origin", "main"]);
    let b = tmp.path().join("b");
    sh(tmp.path(), &["clone", "-q", bare.to_str().unwrap(), "b"]);
    (tmp, a, b)
}

#[test]
fn push_sets_upstream_then_pull_and_fetch() {
    let (_t, a, b) = with_remote();
    remote::push(&a, false).unwrap();
    assert_eq!(status::read(&a).unwrap().head.upstream.as_deref(), Some("origin/main"));

    sh(&b, &["config", "user.name", "B"]);
    sh(&b, &["config", "user.email", "b@example.com"]);
    sh(&b, &["pull", "-q"]);
    write(&b, "g.txt", "from b\n");
    commit_all(&b, "from b");
    remote::push(&b, false).unwrap();

    remote::fetch(&a).unwrap();
    assert_eq!(status::read(&a).unwrap().head.behind, 1);
    remote::pull(&a, false).unwrap();
    assert!(a.join("g.txt").exists());
    assert_eq!(remote::list(&a).unwrap()[0].name, "origin");
}

#[test]
fn checkout_remote_branch_creates_tracking_branch() {
    let (_t, a, b) = with_remote();
    refs::create(&a, "feature/x", None, true).unwrap();
    write(&a, "x.txt", "x\n");
    commit_all(&a, "x");
    remote::push(&a, false).unwrap();
    remote::fetch(&b).unwrap();
    refs::checkout(&b, "origin/feature/x", true).unwrap();
    let st = status::read(&b).unwrap();
    assert_eq!(st.head.branch.as_deref(), Some("feature/x"));
    assert_eq!(st.head.upstream.as_deref(), Some("origin/feature/x"));
    // If it already exists, just check out that local branch
    refs::checkout(&b, "main", false).unwrap();
    refs::checkout(&b, "origin/feature/x", true).unwrap();
}

#[test]
fn branch_create_rename_delete_merge_and_tags() {
    isolate_env();
    let tmp = TempDir::new().unwrap();
    let d = tmp.path().join("r");
    init(&d);
    write(&d, "a.txt", "a\n");
    commit_all(&d, "a");
    refs::create(&d, "topic", None, true).unwrap();
    write(&d, "t.txt", "t\n");
    commit_all(&d, "t");
    refs::checkout(&d, "main", false).unwrap();
    assert!(refs::delete(&d, "topic", false).is_err(), "an unmerged branch can't be deleted with -d");
    refs::merge(&d, "topic").unwrap();
    assert!(d.join("t.txt").exists());
    refs::rename(&d, "topic", "done/topic").unwrap();
    refs::delete(&d, "done/topic", false).unwrap();
    assert!(refs::create(&d, "-bad", None, false).is_err());
    assert!(refs::create(&d, "bad name", None, false).is_err());

    let oid = head(&d);
    refs::create_tag(&d, "v1.0", &oid, Some("release")).unwrap();
    refs::create_tag(&d, "light", &oid, None).unwrap();
    let tags = refs::tags(&d).unwrap();
    assert!(tags.iter().all(|t| t.oid == oid), "{tags:?}");
    refs::delete_tag(&d, "light").unwrap();
    assert_eq!(refs::tags(&d).unwrap().len(), 1);
}

#[test]
fn stash_save_list_apply_drop() {
    isolate_env();
    let tmp = TempDir::new().unwrap();
    let d = tmp.path().join("r");
    init(&d);
    write(&d, "a.txt", "a\n");
    commit_all(&d, "a");
    assert!(stash::save(&d, "", true, &[]).is_err(), "error when nothing changed");
    write(&d, "a.txt", "changed\n");
    write(&d, "new.txt", "new\n");
    stash::save(&d, "wip — café", true, &[]).unwrap();
    assert!(status::read(&d).unwrap().unstaged.is_empty());
    let list = stash::list(&d).unwrap();
    assert_eq!(list.len(), 1);
    assert!(list[0].message.contains("wip — café"));
    let head = log::read(&d, 0, 1, false, None).unwrap()[0].oid.clone();
    assert_eq!(list[0].parents.len(), 3, "made on HEAD, plus the index and the untracked files");
    assert_eq!(list[0].parents[0], head);
    assert!(!list[0].author_name.is_empty() && list[0].author_email.contains('@'));
    let all = log::read(&d, 0, 50, true, None).unwrap();
    assert_eq!(all.iter().map(|c| c.oid.as_str()).collect::<Vec<_>>(), vec![head.as_str()], "no stash commits in the log, the page draws them");
    assert!(history::search_commits(&d, "wip", 10).unwrap().is_empty(), "nor in search");
    let oid = list[0].oid.clone();
    stash::apply(&d, &oid, false).unwrap();
    assert_eq!(status::read(&d).unwrap().unstaged.len(), 2);
    stash::drop(&d, &oid).unwrap();
    assert!(stash::list(&d).unwrap().is_empty());
}

#[test]
fn stashes_only_the_chosen_files_including_a_new_one() {
    isolate_env();
    let tmp = TempDir::new().unwrap();
    let d = tmp.path().join("r");
    init(&d);
    write(&d, "a.txt", "a\n");
    write(&d, "b.txt", "b\n");
    commit_all(&d, "base");
    write(&d, "a.txt", "a changed\n");
    write(&d, "b.txt", "b changed\n");
    write(&d, "new.txt", "new\n");
    stash::save(&d, "just a and new", true, &["a.txt".into(), "new.txt".into()]).unwrap();
    let st = status::read(&d).unwrap();
    assert_eq!(st.unstaged.iter().map(|f| f.path.as_str()).collect::<Vec<_>>(), ["b.txt"], "b stays, a and new are stashed");
    let oid = stash::list(&d).unwrap()[0].oid.clone();
    stash::apply(&d, &oid, true).unwrap();
    assert_eq!(status::read(&d).unwrap().unstaged.len(), 3);
}

#[test]
fn hunk_stage_unstage_discard_and_file_discard() {
    isolate_env();
    let tmp = TempDir::new().unwrap();
    let d = tmp.path().join("r");
    init(&d);
    let base: String = (1..=30).map(|i| format!("line {i}\r\n")).collect();
    write(&d, "f.txt", &base);
    commit_all(&d, "base");
    let changed = base.replace("line 2\r\n", "LINE 2\r\n").replace("line 28\r\n", "LINE 28\r\n");
    write(&d, "f.txt", &changed);

    let unstaged = diff::read(&d, "f.txt", None, DiffSource::Unstaged).unwrap();
    assert_eq!(unstaged.hunks.len(), 2);
    worktree::apply_hunk(&d, "f.txt", 1, HunkAction::Stage, 3).unwrap();
    let staged = diff::read(&d, "f.txt", None, DiffSource::Staged).unwrap();
    assert_eq!(staged.hunks.len(), 1);
    assert!(staged.hunks[0].lines.iter().any(|l| l.text == "LINE 28"));

    worktree::apply_hunk(&d, "f.txt", 0, HunkAction::Unstage, 3).unwrap();
    assert!(status::read(&d).unwrap().staged.is_empty());

    worktree::apply_hunk(&d, "f.txt", 0, HunkAction::Discard, 3).unwrap();
    let left = fs::read_to_string(d.join("f.txt")).unwrap();
    assert!(left.contains("line 2\r\n") && left.contains("LINE 28\r\n"), "discards only the first hunk, keeping CRLF");

    write(&d, "junk.txt", "x\n");
    worktree::discard(&d, &["f.txt".into()], &["junk.txt".into()]).unwrap();
    assert!(status::read(&d).unwrap().unstaged.is_empty());
}

#[test]
fn conflict_resolve_continue_and_abort() {
    isolate_env();
    let tmp = TempDir::new().unwrap();
    let d = tmp.path().join("r");
    init(&d);
    write(&d, "c.txt", "base\n");
    commit_all(&d, "base");
    sh(&d, &["checkout", "-q", "-b", "side"]);
    write(&d, "c.txt", "side\n");
    commit_all(&d, "side");
    sh(&d, &["checkout", "-q", "main"]);
    write(&d, "c.txt", "main\n");
    commit_all(&d, "main");

    let err = refs::merge(&d, "side").unwrap_err();
    assert!(err.message.contains("CONFLICT"), "merge conflict message should name the file: {}", err.message);
    let st = status::read(&d).unwrap();
    assert_eq!(st.operation, Some(Operation::Merge));
    worktree::resolve_with(&d, "c.txt", Side::Theirs).unwrap();
    assert_eq!(fs::read_to_string(d.join("c.txt")).unwrap(), "side\n");
    worktree::continue_operation(&d).unwrap();
    let st = status::read(&d).unwrap();
    assert_eq!(st.operation, None);
    assert_eq!(log::read(&d, 0, 1, false, None).unwrap()[0].parents.len(), 2);

    // Conflict again, and abort this time
    sh(&d, &["checkout", "-q", "-b", "side2", "HEAD~1"]);
    write(&d, "c.txt", "side2\n");
    commit_all(&d, "side2");
    sh(&d, &["checkout", "-q", "main"]);
    assert!(refs::merge(&d, "side2").is_err());
    worktree::abort_operation(&d).unwrap();
    assert_eq!(status::read(&d).unwrap().operation, None);
}

#[test]
fn cherry_pick_revert_reset_search_files() {
    isolate_env();
    let tmp = TempDir::new().unwrap();
    let d = tmp.path().join("r");
    init(&d);
    write(&d, "a.txt", "a\n");
    commit_all(&d, "first commit é");
    sh(&d, &["checkout", "-q", "-b", "side"]);
    write(&d, "pick.txt", "p\n");
    commit_all(&d, "pïcked commit");
    let pick = head(&d);
    sh(&d, &["checkout", "-q", "main"]);
    history::cherry_pick(&d, &pick).unwrap();
    assert!(d.join("pick.txt").exists());
    history::revert(&d, &head(&d), false).unwrap();
    assert!(!d.join("pick.txt").exists());

    let first = log::read(&d, 0, 10, false, None).unwrap().last().unwrap().oid.clone();
    history::reset(&d, &first, history::ResetMode::Soft).unwrap();
    assert_eq!(head(&d), first);
    assert!(status::read(&d).unwrap().staged.iter().all(|f| f.kind != ChangeKind::Conflicted));

    let hits = history::search_commits(&d, "pïcked", 10).unwrap();
    assert_eq!(hits[0].oid, pick);
    let by_hash = history::search_commits(&d, &pick[..8], 10).unwrap();
    assert_eq!(by_hash[0].oid, pick);
    assert!(history::tracked_files(&d, 100).unwrap().contains(&"a.txt".to_string()));
    let file_log = log::read_path(&d, 0, 10, true, None, Some("pick.txt")).unwrap();
    assert_eq!(file_log[0].oid, pick);
}

#[test]
fn identity_and_credential_store() {
    isolate_env();
    let tmp = TempDir::new().unwrap();
    let d = tmp.path().join("r");
    init(&d);
    let id = config::Identity { name: "Lócal Nàme".into(), email: "local@example.com".into() };
    config::set_identity(&d, "--local", &id).unwrap();
    assert_eq!(config::identity(&d, "--local"), id);
    config::set_identity(&d, "--local", &config::Identity::default()).unwrap();
    assert_eq!(config::identity(&d, "--local").name, "");

    assert!(config::save_credential(&d, "git.example.com", "me", "tok").is_err(), "refuses to save without a helper");
    let store = tmp.path().join("creds");
    // Forward slashes: git hands the helper line to a shell, which would eat Windows backslashes.
    sh(&d, &["config", "credential.helper", &format!("store --file={}", store.display().to_string().replace('\\', "/"))]);
    config::save_credential(&d, "git.example.com", "me", "tok-123").unwrap();
    assert!(fs::read_to_string(&store).unwrap().contains("me:tok-123@git.example.com"));
    config::remove_credential(&d, "git.example.com", "me").unwrap();
    assert!(!fs::read_to_string(&store).unwrap().contains("tok-123"));
}

#[test]
fn add_edit_and_remove_remotes() {
    isolate_env();
    let tmp = TempDir::new().unwrap();
    let d = tmp.path().join("r");
    init(&d);
    remote::add(&d, "upstream", "https://example.com/team/app.git").unwrap();
    assert!(remote::add(&d, "-x", "https://example.com/a.git").is_err(), "names that look like options are refused");
    assert!(remote::add(&d, "bad name", "https://example.com/a.git").is_err());
    remote::edit(&d, "upstream", "company", "git@example.com:team/app.git").unwrap();
    let list = remote::list(&d).unwrap();
    assert_eq!(list.len(), 1);
    assert_eq!((list[0].name.as_str(), list[0].url.as_str()), ("company", "git@example.com:team/app.git"));
    remote::remove(&d, "company").unwrap();
    assert!(remote::list(&d).unwrap().is_empty());
}

#[test]
fn clean_up_remote_branches() {
    isolate_env();
    let tmp = TempDir::new().unwrap();
    let server = tmp.path().join("server.git");
    sh(tmp.path(), &["init", "-q", "--bare", "-b", "main", server.to_str().unwrap()]);
    let d = tmp.path().join("r");
    init(&d);
    write(&d, "a.txt", "1\n");
    commit_all(&d, "one");
    sh(&d, &["remote", "add", "origin", server.to_str().unwrap()]);
    sh(&d, &["push", "-q", "origin", "main", "main:topic", "main:old"]);
    sh(&d, &["fetch", "-q", "origin"]);

    // Delete on the server
    remote::delete_on_remote(&d, "origin", "topic").unwrap();
    assert!(git(&server, &["rev-parse", "--verify", "-q", "refs/heads/topic"], Access::Read).is_err());
    // old, deleted on the server separately, has its copy pruned
    sh(&server, &["update-ref", "-d", "refs/heads/old"]);
    assert!(remote::prune(&d, "origin").unwrap().contains("Pruned 1"));
    // Copies left after the remote's settings were removed (win/*)
    sh(&d, &["update-ref", "refs/remotes/win/leftover", "HEAD"]);
    sh(&d, &["update-ref", "refs/remotes/win/second", "HEAD"]);
    remote::delete_tracking(&d, "win/second").unwrap();
    assert_eq!(remote::delete_all_tracking(&d, "win").unwrap(), 1);
    assert!(git(&d, &["for-each-ref", "refs/remotes/win/"], Access::Read).unwrap().text().trim().is_empty());
    assert!(remote::delete_on_remote(&d, "win", "x").is_err(), "unknown remote is refused");
}

#[test]
fn range_changes_and_multi_pick() {
    isolate_env();
    let tmp = TempDir::new().unwrap();
    let d = tmp.path().join("r");
    init(&d);
    write(&d, "a.txt", "1\n");
    commit_all(&d, "base");
    sh(&d, &["checkout", "-q", "-b", "topic"]);
    write(&d, "a.txt", "1\n2\n");
    commit_all(&d, "two");
    write(&d, "b.txt", "b\n");
    commit_all(&d, "add b");
    let log = git(&d, &["log", "--format=%H", "-3"], Access::Read).unwrap().text();
    let oids: Vec<&str> = log.lines().collect(); // newest first: add b, two, base
    // Combined changes of two commits (two, add b) = base..add b
    let files = range::files(&d, oids[2], oids[0]).unwrap();
    assert_eq!(files.iter().map(|f| f.path.as_str()).collect::<Vec<_>>(), vec!["a.txt", "b.txt"]);
    let diff = range::file_diff(&d, oids[2], oids[0], "a.txt", None, Default::default()).unwrap();
    assert!(diff.hunks[0].lines.iter().any(|l| l.text == "2"));
    // A selection that reaches the first commit compares against the empty tree
    assert_eq!(range::files(&d, range::EMPTY_TREE, oids[2]).unwrap().len(), 1);
    // Back on main, cherry-pick the two commits oldest first, then revert newest first
    sh(&d, &["checkout", "-q", "main"]);
    range::cherry_pick_many(&d, &[oids[1].to_string(), oids[0].to_string()]).unwrap();
    assert!(d.join("b.txt").exists());
    let head = git(&d, &["log", "--format=%H", "-2"], Access::Read).unwrap().text();
    let picked: Vec<String> = head.lines().map(str::to_string).collect();
    range::revert_many(&d, &picked).unwrap();
    assert!(!d.join("b.txt").exists());
    assert_eq!(fs::read_to_string(d.join("a.txt")).unwrap(), "1\n");
}

#[test]
fn push_a_tag_and_delete_it_on_the_server() {
    let (_t, a, b) = with_remote();
    refs::create_tag(&a, "v1", &head(&a), None).unwrap();
    // A branch of the same name must not be what gets pushed or deleted.
    sh(&a, &["branch", "v1"]);
    remote::push_tag(&a, "origin", "v1").unwrap();
    let on_server = |name: &str| !git(&b, &["ls-remote", "--tags", "origin", name], Access::Read).unwrap().text().trim().is_empty();
    assert!(on_server("refs/tags/v1"));
    assert!(git(&b, &["ls-remote", "--heads", "origin", "v1"], Access::Read).unwrap().text().trim().is_empty(), "only the tag went");
    remote::delete_tag_on_remote(&a, "origin", "v1").unwrap();
    assert!(!on_server("refs/tags/v1"));
    remote::delete_tag_on_remote(&a, "origin", "v1").expect("a tag the server doesn't have counts as deleted");
    assert!(remote::push_tag(&a, "nowhere", "v1").is_err());
    assert!(remote::push_tag(&a, "origin", "--force").is_err());
}
