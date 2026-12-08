//! Removing a linked worktree against real git, so its branch can then be deleted.

use super::runner::{git, Access};
use super::worktrees::{list, remove};
use std::fs;
use std::path::Path;
use std::sync::Once;
use tempfile::TempDir;

static ENV: Once = Once::new();

fn run(d: &Path, args: &[&str]) -> Result<String, String> {
    git(d, args, Access::Write).map(|o| o.text()).map_err(|e| e.to_string())
}

/// A repository with one commit and a linked worktree on branch wt. Returns the worktree path as git lists it.
fn repo_with_worktree() -> (TempDir, String) {
    ENV.call_once(|| unsafe {
        std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
        std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
    });
    let tmp = TempDir::new().unwrap();
    let d = tmp.path().join("repo");
    fs::create_dir(&d).unwrap();
    for args in [&["init", "-q", "-b", "main"][..], &["config", "user.name", "T"], &["config", "user.email", "t@example.com"]] {
        run(&d, args).unwrap();
    }
    fs::write(d.join("a.txt"), "a\n").unwrap();
    run(&d, &["add", "-A"]).unwrap();
    run(&d, &["commit", "-q", "-m", "a"]).unwrap();
    run(&d, &["worktree", "add", "-q", "-b", "wt", tmp.path().join("wt").to_str().unwrap()]).unwrap();
    let path = list(&d).unwrap().into_iter().find(|w| !w.is_main).unwrap().path;
    (tmp, path)
}

#[test]
fn removing_the_worktree_lets_its_branch_be_deleted() {
    let (tmp, path) = repo_with_worktree();
    let d = tmp.path().join("repo");
    assert!(run(&d, &["branch", "-d", "wt"]).unwrap_err().contains("worktree"));
    remove(&d, &path, false).unwrap();
    assert!(!Path::new(&path).exists());
    run(&d, &["branch", "-d", "wt"]).unwrap();
}

#[test]
fn uncommitted_files_need_force() {
    let (tmp, path) = repo_with_worktree();
    let d = tmp.path().join("repo");
    fs::write(Path::new(&path).join("new.txt"), "n\n").unwrap();
    assert!(remove(&d, &path, false).unwrap_err().to_string().contains("modified or untracked files"));
    assert!(Path::new(&path).exists());
    remove(&d, &path, true).unwrap();
    assert!(!Path::new(&path).exists());
}

#[test]
fn the_main_tree_stays_and_a_missing_folder_is_pruned() {
    let (tmp, path) = repo_with_worktree();
    let d = tmp.path().join("repo");
    let main = list(&d).unwrap().into_iter().find(|w| w.is_main).unwrap().path;
    assert!(remove(&d, &main, true).is_err());
    fs::remove_dir_all(&path).unwrap();
    remove(&d, &path, false).unwrap();
    assert_eq!(list(&d).unwrap().len(), 1);
    run(&d, &["branch", "-d", "wt"]).unwrap();
}
