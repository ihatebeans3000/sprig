//! Commands that change the repository. The frontend handles confirming risky actions.
//! Whatever overwrites or deletes working-tree files keeps a backup first (backup.rs) and stops if it can't.

use crate::backup::{self, Backup};
use crate::commands::{blocking, config_dir, home_dir};
use crate::git::{
    self, config::Identity, history::ResetMode, worktree::{HunkAction, Side}, GitResult,
};
use std::path::{Path, PathBuf};
use tauri::Runtime;

#[tauri::command]
pub async fn stage(repo: String, paths: Vec<String>) -> GitResult<()> {
    blocking(move || git::ops::stage(Path::new(&repo), &paths)).await
}

#[tauri::command]
pub async fn unstage(repo: String, paths: Vec<String>) -> GitResult<()> {
    blocking(move || git::ops::unstage(Path::new(&repo), &paths)).await
}

#[tauri::command]
pub async fn commit(repo: String, message: String, amend: bool) -> GitResult<String> {
    blocking(move || git::ops::commit(Path::new(&repo), &message, amend)).await
}

#[tauri::command]
pub async fn discard<R: Runtime>(app: tauri::AppHandle<R>, repo: String, tracked: Vec<String>, untracked: Vec<String>) -> GitResult<Backup> {
    let base = config_dir(&app)?;
    blocking(move || {
        let r = Path::new(&repo);
        let kept = backup::save(&base, r, &[tracked.clone(), untracked.clone()].concat(), "Discard changes")?;
        git::worktree::discard(r, &tracked, &untracked).map(|_| kept)
    })
    .await
}

#[tauri::command]
pub async fn apply_hunk<R: Runtime>(app: tauri::AppHandle<R>, repo: String, path: String, hunk_index: usize, action: HunkAction, context: u32) -> GitResult<Option<Backup>> {
    let base = config_dir(&app)?;
    blocking(move || {
        let r = Path::new(&repo);
        let kept = keep_before_discard(&base, r, &path, action, "Discard hunk")?;
        git::worktree::apply_hunk(r, &path, hunk_index, action, context).map(|_| kept)
    })
    .await
}

/// A backup of the file when the action discards working-tree changes; None for stage and unstage.
fn keep_before_discard(base: &Path, repo: &Path, path: &str, action: HunkAction, reason: &str) -> GitResult<Option<Backup>> {
    if action != HunkAction::Discard {
        return Ok(None);
    }
    backup::save(base, repo, &[path.to_string()], reason).map(Some)
}

/// Stages, unstages or discards only the picked lines of the shown diff.
#[tauri::command]
pub async fn apply_lines<R: Runtime>(
    app: tauri::AppHandle<R>, repo: String, path: String, picks: Vec<git::lines::LinePick>, action: HunkAction, context: u32,
) -> GitResult<Option<Backup>> {
    let base = config_dir(&app)?;
    blocking(move || {
        let r = Path::new(&repo);
        let kept = keep_before_discard(&base, r, &path, action, "Discard lines")?;
        git::lines::apply_lines(r, &path, &picks, action, context).map(|_| kept)
    })
    .await
}

#[tauri::command]
pub async fn resolve_conflict<R: Runtime>(app: tauri::AppHandle<R>, repo: String, path: String, side: Side) -> GitResult<Backup> {
    let base = config_dir(&app)?;
    blocking(move || {
        let r = Path::new(&repo);
        let kept = backup::save(&base, r, &[path.clone()], "Resolve conflict")?;
        git::worktree::resolve_with(r, &path, side).map(|_| kept)
    })
    .await
}

#[tauri::command]
pub async fn abort_operation(repo: String) -> GitResult<()> {
    blocking(move || git::worktree::abort_operation(Path::new(&repo))).await
}

#[tauri::command]
pub async fn continue_operation(repo: String) -> GitResult<()> {
    blocking(move || git::worktree::continue_operation(Path::new(&repo))).await
}

#[tauri::command]
pub async fn fetch(repo: String) -> GitResult<git::remote::Fetched> {
    blocking(move || git::remote::fetch(Path::new(&repo))).await
}

/// Where yours and the server's copy of each moved tag point (asks the servers).
#[tauri::command]
pub async fn describe_moved_tags(repo: String, moved: Vec<git::tag_moves::MovedTag>) -> GitResult<Vec<git::tag_moves::TagMove>> {
    blocking(move || git::tag_moves::describe(Path::new(&repo), &moved)).await
}

/// Replaces these tags with the server's copy.
#[tauri::command]
pub async fn replace_moved_tags(repo: String, moved: Vec<git::tag_moves::MovedTag>) -> GitResult<()> {
    blocking(move || git::tag_moves::replace(Path::new(&repo), &moved)).await
}

#[tauri::command]
pub async fn pull(repo: String, rebase: bool) -> GitResult<String> {
    blocking(move || git::remote::pull(Path::new(&repo), rebase)).await
}

#[tauri::command]
pub async fn push(repo: String, force_with_lease: bool) -> GitResult<String> {
    blocking(move || git::remote::push(Path::new(&repo), force_with_lease)).await
}

#[tauri::command]
pub async fn push_branch(repo: String, options: git::remote::PushOptions) -> GitResult<String> {
    blocking(move || git::remote::push_branch(Path::new(&repo), &options)).await
}

#[tauri::command]
pub async fn pull_from(repo: String, remote: String, branch: String, rebase: bool, autostash: bool) -> GitResult<String> {
    blocking(move || git::remote::pull_from(Path::new(&repo), &remote, &branch, rebase, autostash)).await
}

#[tauri::command]
pub async fn checkout_branch(repo: String, name: String, remote: bool) -> GitResult<git::switch::SwitchOutcome> {
    blocking(move || git::switch::switch(Path::new(&repo), &git::switch::Target::Branch { name: &name, remote })).await
}

#[tauri::command]
pub async fn checkout_commit(repo: String, oid: String) -> GitResult<git::switch::SwitchOutcome> {
    blocking(move || git::switch::switch(Path::new(&repo), &git::switch::Target::Commit(&oid))).await
}

/// Stashes the uncommitted changes, then switches to the branch (or the commit, with detach). Returns the stash's oid.
#[tauri::command]
pub async fn stash_and_switch(repo: String, name: String, remote: bool, detach: bool, include_untracked: bool, message: String) -> GitResult<String> {
    blocking(move || {
        let target = if detach { git::switch::Target::Commit(&name) } else { git::switch::Target::Branch { name: &name, remote } };
        git::switch::stash_and_switch(Path::new(&repo), &target, &message, include_untracked)
    })
    .await
}

/// Keeps a backup of every changed file and the new files in the way (`files`), then switches discarding the changes.
/// The backup is returned so the page can offer to restore it.
#[tauri::command]
pub async fn discard_and_switch<R: Runtime>(
    app: tauri::AppHandle<R>, repo: String, name: String, remote: bool, detach: bool, files: Vec<String>,
) -> GitResult<Backup> {
    let base = config_dir(&app)?;
    blocking(move || {
        let target = if detach { git::switch::Target::Commit(&name) } else { git::switch::Target::Branch { name: &name, remote } };
        crate::discard_switch::run(&base, Path::new(&repo), &target, &name, &files)
    })
    .await
}

#[tauri::command]
pub async fn create_branch(repo: String, name: String, start: Option<String>, checkout: bool) -> GitResult<()> {
    blocking(move || git::refs::create(Path::new(&repo), &name, start.as_deref(), checkout)).await
}

#[tauri::command]
pub async fn delete_branch(repo: String, name: String, force: bool) -> GitResult<()> {
    blocking(move || git::refs::delete(Path::new(&repo), &name, force)).await
}

#[tauri::command]
pub async fn rename_branch(repo: String, from: String, to: String) -> GitResult<()> {
    blocking(move || git::refs::rename(Path::new(&repo), &from, &to)).await
}

#[tauri::command]
pub async fn merge_branch(repo: String, name: String, mode: Option<String>) -> GitResult<()> {
    blocking(move || git::refs::merge(Path::new(&repo), &name, mode.as_deref().unwrap_or("default"))).await
}

#[tauri::command]
pub async fn create_tag(repo: String, name: String, oid: String, message: Option<String>) -> GitResult<()> {
    blocking(move || git::refs::create_tag(Path::new(&repo), &name, &oid, message.as_deref())).await
}

#[tauri::command]
pub async fn delete_tag(repo: String, name: String) -> GitResult<()> {
    blocking(move || git::refs::delete_tag(Path::new(&repo), &name)).await
}

#[tauri::command]
pub async fn stash_save(repo: String, message: String, include_untracked: bool, paths: Option<Vec<String>>) -> GitResult<()> {
    blocking(move || git::stash::save(Path::new(&repo), &message, include_untracked, &paths.unwrap_or_default())).await
}

#[tauri::command]
pub async fn stash_apply(repo: String, oid: String, pop: bool) -> GitResult<git::stash::Applied> {
    blocking(move || git::stash::apply(Path::new(&repo), &oid, pop)).await
}

#[tauri::command]
pub async fn stash_drop(repo: String, oid: String) -> GitResult<()> {
    blocking(move || git::stash::drop(Path::new(&repo), &oid)).await
}

#[tauri::command]
pub async fn cherry_pick(repo: String, oid: String, options: Option<git::history::ApplyOptions>) -> GitResult<()> {
    blocking(move || git::history::apply_commits(Path::new(&repo), "cherry-pick", &[oid], options.unwrap_or_default())).await
}

#[tauri::command]
pub async fn revert_commit(repo: String, oid: String, is_merge: bool, no_commit: Option<bool>) -> GitResult<()> {
    let options = git::history::ApplyOptions { first_parent: is_merge, no_commit: no_commit.unwrap_or(false), ..Default::default() };
    blocking(move || git::history::apply_commits(Path::new(&repo), "revert", &[oid], options)).await
}

/// Saves the conflict editor's text (line endings and BOM kept, refused if the file changed on disk or markers remain)
/// and stages it. Keeps a backup of the file first.
#[tauri::command]
pub async fn resolve_conflict_text<R: Runtime>(
    app: tauri::AppHandle<R>, repo: String, path: String, text: String, expected_hash: String, line_ending: String, bom: bool,
) -> GitResult<Backup> {
    let base = config_dir(&app)?;
    blocking(move || {
        let r = Path::new(&repo);
        let kept = backup::save(&base, r, &[path.clone()], "Resolve conflict")?;
        git::conflict::resolve_text(r, &path, &text, &expected_hash, &line_ending, bom).map(|_| kept)
    })
    .await
}

/// Puts the conflict markers back as git wrote them ("Start over"). Keeps a backup of the file first.
#[tauri::command]
pub async fn restart_conflict<R: Runtime>(app: tauri::AppHandle<R>, repo: String, path: String) -> GitResult<Backup> {
    let base = config_dir(&app)?;
    blocking(move || {
        let r = Path::new(&repo);
        let kept = backup::save(&base, r, &[path.clone()], "Start conflict over")?;
        git::conflict::restart(r, &path).map(|_| kept)
    })
    .await
}

/// The commits from `from` up to HEAD that "Edit history" can rewrite.
#[tauri::command]
pub async fn rebase_plan(repo: String, from: String) -> GitResult<git::rebase::Plan> {
    blocking(move || git::rebase::plan(Path::new(&repo), &from)).await
}

#[tauri::command]
pub async fn rebase_rewrite(repo: String, plan: git::rebase::Plan, steps: Vec<git::rebase::Step>) -> GitResult<git::rebase::Outcome> {
    blocking(move || git::rebase::rewrite(Path::new(&repo), &plan, &steps)).await
}

#[tauri::command]
pub async fn rebase_onto(repo: String, upstream: String) -> GitResult<git::rebase::Outcome> {
    blocking(move || git::rebase::onto(Path::new(&repo), &upstream)).await
}

#[tauri::command]
pub async fn reset_to(repo: String, oid: String, mode: ResetMode) -> GitResult<()> {
    blocking(move || git::history::reset(Path::new(&repo), &oid, mode)).await
}

#[tauri::command]
pub async fn set_identity(repo: Option<String>, scope: String, identity: Identity) -> GitResult<()> {
    let dir = repo.map(PathBuf::from).unwrap_or_else(home_dir);
    let flag = if scope == "local" { "--local" } else { "--global" };
    blocking(move || git::config::set_identity(&dir, flag, &identity)).await
}

#[tauri::command]
pub async fn add_remote(repo: String, name: String, url: String) -> GitResult<()> {
    blocking(move || git::remote::add(Path::new(&repo), name.trim(), &url)).await
}

#[tauri::command]
pub async fn edit_remote(repo: String, name: String, new_name: String, url: String) -> GitResult<()> {
    blocking(move || git::remote::edit(Path::new(&repo), &name, new_name.trim(), &url)).await
}

#[tauri::command]
pub async fn remove_remote(repo: String, name: String) -> GitResult<()> {
    blocking(move || git::remote::remove(Path::new(&repo), &name)).await
}

#[tauri::command]
pub async fn delete_remote_tracking(repo: String, name: String) -> GitResult<()> {
    blocking(move || git::remote::delete_tracking(Path::new(&repo), &name)).await
}

#[tauri::command]
pub async fn delete_all_remote_tracking(repo: String, remote: String) -> GitResult<usize> {
    blocking(move || git::remote::delete_all_tracking(Path::new(&repo), &remote)).await
}

#[tauri::command]
pub async fn delete_remote_branch(repo: String, remote: String, branch: String) -> GitResult<String> {
    blocking(move || git::remote::delete_on_remote(Path::new(&repo), &remote, &branch)).await
}

#[tauri::command]
pub async fn push_tag(repo: String, remote: String, name: String) -> GitResult<String> {
    blocking(move || git::remote::push_tag(Path::new(&repo), &remote, &name)).await
}

#[tauri::command]
pub async fn delete_remote_tag(repo: String, remote: String, name: String) -> GitResult<String> {
    blocking(move || git::remote::delete_tag_on_remote(Path::new(&repo), &remote, &name)).await
}

#[tauri::command]
pub async fn prune_remote(repo: String, remote: String) -> GitResult<String> {
    blocking(move || git::remote::prune(Path::new(&repo), &remote)).await
}

#[tauri::command]
pub async fn cherry_pick_many(repo: String, oids: Vec<String>, options: Option<git::history::ApplyOptions>) -> GitResult<()> {
    blocking(move || git::history::apply_commits(Path::new(&repo), "cherry-pick", &oids, options.unwrap_or_default())).await
}

#[tauri::command]
pub async fn revert_many(repo: String, oids: Vec<String>, no_commit: Option<bool>) -> GitResult<()> {
    let options = git::history::ApplyOptions { no_commit: no_commit.unwrap_or(false), ..Default::default() };
    blocking(move || git::history::apply_commits(Path::new(&repo), "revert", &oids, options)).await
}
