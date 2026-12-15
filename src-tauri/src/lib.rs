mod commands;
mod commands_app;
mod commands_clone;
mod commands_files;
mod commands_github;
mod commands_recover;
mod commands_tools;
mod dart_packages;
mod commands_write;
mod account_repos;
mod accounts_api;
mod avatars;
mod backup;
mod blur;
mod discover;
mod discard_switch;
mod submodule_removal;
mod update;
mod file_uri;
#[cfg(target_os = "macos")]
mod frame_rate;
mod github_oauth;
mod image;
mod launch;
mod git;
#[cfg(target_os = "macos")]
mod menu;
mod navigate;
mod recent;
mod settings;
mod watch_scope;
mod watcher;
mod workfile;

#[cfg(test)]
mod ipc_tests;
#[cfg(test)]
mod watch_scope_tests;

/// Registers the commands the frontend calls. Tests use the same list.
pub fn register_commands<R: tauri::Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
    builder.invoke_handler(tauri::generate_handler![
        commands::open_repo,
        commands::recent_repos,
        commands::forget_repo,
        commands::missing_repos,
        commands::status,
        commands::diff_file,
        commands::log,
        commands::branches,
        commands::commit_files,
        commands::commit_diff,
        commands::commit_message,
        commands::prepared_message,
        commands::remotes,
        commands::tags,
        commands::stashes,
        commands::tracked_files,
        commands::search_commits,
        commands::identity,
        commands::credential_helper,
        commands::worktrees,
        commands::remove_worktree,
        commands::discover_repos,
        commands::email_hash,
        commands::author_avatar,
        commands::commit_details,
        commands::range_files,
        commands::range_diff,
        commands::range_stats,
        commands_write::cherry_pick_many,
        commands_write::revert_many,
        commands_write::add_remote,
        commands_write::edit_remote,
        commands_write::remove_remote,
        commands_write::delete_remote_tracking,
        commands_write::delete_all_remote_tracking,
        commands_write::delete_remote_branch,
        commands_write::push_tag,
        commands_write::push_branch,
        commands_write::discard_and_switch,
        commands_tools::submodules,
        commands_tools::update_submodules,
        commands_tools::add_submodule,
        commands_tools::remove_submodule,
        commands_tools::inspect_patch,
        commands_tools::apply_patch,
        commands_tools::open_difftool,
        commands_app::list_launchers,
        commands_app::open_with,
        commands_tools::flow_config,
        commands_tools::flow_init,
        commands_tools::flow_start,
        commands_tools::flow_finish,
        commands_write::pull_from,
        commands_write::delete_remote_tag,
        commands_write::prune_remote,
        commands_write::stage,
        commands_write::unstage,
        commands_write::commit,
        commands_write::discard,
        commands_write::apply_hunk,
        commands_write::apply_lines,
        commands_write::resolve_conflict,
        commands_write::resolve_conflict_text,
        commands_write::restart_conflict,
        commands_write::abort_operation,
        commands_write::continue_operation,
        commands_write::fetch,
        commands_write::describe_moved_tags,
        commands_write::replace_moved_tags,
        commands_write::pull,
        commands_write::push,
        commands_write::checkout_branch,
        commands_write::checkout_commit,
        commands_write::stash_and_switch,
        commands_write::create_branch,
        commands_write::delete_branch,
        commands_write::rename_branch,
        commands_write::merge_branch,
        commands_write::create_tag,
        commands_write::delete_tag,
        commands_write::stash_save,
        commands_write::stash_apply,
        commands_write::stash_drop,
        commands_write::cherry_pick,
        commands_write::revert_commit,
        commands_write::reset_to,
        commands_write::rebase_plan,
        commands_write::rebase_rewrite,
        commands_write::rebase_onto,
        commands_recover::list_backups,
        commands_recover::restore_backup,
        commands_recover::commit_is_pushed,
        commands_recover::undo_commit,
        commands_recover::branch_reflog,
        commands_recover::restore_branch,
        commands_recover::set_unsaved,
        commands_recover::quit_app,
        commands_write::set_identity,
        commands_app::get_settings,
        commands_app::save_settings,
        commands_app::git_info,
        commands_app::install_command_line_tools,
        commands_app::command_line_tools_installer_open,
        commands_app::list_accounts,
        commands_app::add_account,
        commands_github::github_sign_in_ready,
        commands_github::github_sign_in_start,
        commands_github::github_sign_in_poll,
        commands_app::remove_account,
        commands_app::verify_account,
        commands_app::set_window_blur,
        commands_app::set_window_backdrop,
        commands_clone::clone_repo,
        commands_files::list_files,
        commands_files::read_file,
        commands_files::branch_start,
        commands_files::read_image,
        commands_files::save_file,
        commands_files::blame_file,
        commands_files::grep_files,
        commands_files::find_definitions,
        commands_files::read_external_file,
        commands_files::warm_definitions,
        commands_app::list_account_repos,
        commands_clone::cancel_clone,
        commands_app::watch_repo,
        commands_app::unwatch_repo,
        commands_app::open_file,
        commands_app::reveal_file,
        update::app_version,
        update::ready_update,
        update::check_update,
        update::install_update,
    ])
}

/// Context holding config and assets. generate_context! can expand only once per crate, so it lives here.
pub(crate) fn app_context<R: tauri::Runtime>() -> tauri::Context<R> {
    tauri::generate_context!()
}

/// macOS: the main window, made here rather than at startup (tauri.macos.conf.json has "create": false) so its webview
/// gets a configuration before the page loads (frame_rate.rs: drawing at 120 Hz on ProMotion displays).
/// Elsewhere tauri makes it from the config as usual.
#[cfg(target_os = "macos")]
fn create_main_window(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let config = app.config().app.windows.iter().find(|w| w.label == "main").cloned().ok_or("no main window in tauri.macos.conf.json")?;
    let mut builder = tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?;
    if let Some(mtm) = objc2::MainThreadMarker::new() {
        builder = builder.with_webview_configuration(frame_rate::configuration(mtm));
    }
    let _window = builder.build()?;
    #[cfg(debug_assertions)]
    frame_rate::probe(&_window);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(update::PendingUpdate::default())
        .manage(watcher::WatchState(Default::default()))
        .manage(git::clone::CloneControl::default())
        .manage(commands_recover::UnsavedEdits::default())
        .setup(|app| {
            #[cfg(target_os = "macos")]
            create_main_window(app)?;
            commands_app::apply_saved_settings(app.handle());
            #[cfg(target_os = "macos")]
            menu::install(app.handle())?;
            Ok(())
        });
    register_commands(builder)
        .run(app_context())
        .expect("error while running tauri application");
}
