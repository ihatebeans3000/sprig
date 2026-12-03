//! macOS menu bar. Choosing an item sends a "menu" event (item id) to the frontend.
//! Shortcuts tie into the frontend key handling by the same id (Windows uses frontend key handling only).
//! ⌘W closes the repository tab, not the window (no Close Window menu item; the window closes with the red button).

use tauri::menu::{Menu, MenuItem, Submenu, SubmenuBuilder};
use tauri::{AppHandle, Emitter, Runtime};

fn item<R: Runtime>(app: &AppHandle<R>, id: &str, label: &str, accel: &str) -> tauri::Result<MenuItem<R>> {
    MenuItem::with_id(app, id, label, true, Some(accel))
}

/// Item without a shortcut.
fn plain<R: Runtime>(app: &AppHandle<R>, id: &str, label: &str) -> tauri::Result<MenuItem<R>> {
    MenuItem::with_id(app, id, label, true, None::<&str>)
}

fn app_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Submenu<R>> {
    SubmenuBuilder::new(app, "Sprig")
        .about(None)
        .separator()
        .item(&item(app, "settings", "Settings…", "CmdOrCtrl+,")?)
        .separator()
        .services()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        // Not the built-in Quit: Sprig first checks for unsaved edits in the file editor (commands_recover::on_quit).
        .item(&item(app, "quit", "Quit Sprig", "CmdOrCtrl+Q")?)
        .build()
}

fn file_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Submenu<R>> {
    SubmenuBuilder::new(app, "File")
        .item(&item(app, "open_repo", "Open Repository…", "CmdOrCtrl+O")?)
        .item(&item(app, "clone_repo", "Clone Repository…", "CmdOrCtrl+N")?)
        .item(&item(app, "close_repo", "Close Tab", "CmdOrCtrl+W")?)
        .separator()
        .item(&item(app, "open_file", "Open Selected File", "Alt+Shift+CmdOrCtrl+O")?)
        .build()
}

fn edit_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Submenu<R>> {
    SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .separator()
        .item(&item(app, "find_in_file", "Find in File…", "CmdOrCtrl+F")?)
        .item(&item(app, "find", "Find in Files…", "CmdOrCtrl+Shift+F")?)
        .item(&item(app, "go_back", "Go Back", "CmdOrCtrl+[")?)
        .build()
}

fn view_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Submenu<R>> {
    SubmenuBuilder::new(app, "View")
        .item(&item(app, "view_changes", "Changes", "CmdOrCtrl+1")?)
        .item(&item(app, "view_history", "History", "CmdOrCtrl+2")?)
        .item(&item(app, "view_files", "Files", "CmdOrCtrl+3")?)
        .item(&item(app, "toggle_sidebar", "Toggle Sidebar", "Alt+CmdOrCtrl+S")?)
        .separator()
        .item(&item(app, "search", "Search Everywhere…", "CmdOrCtrl+T")?)
        .item(&item(app, "refresh", "Refresh", "CmdOrCtrl+R")?)
        .item(&item(app, "toggle_tree", "Show Files as Tree", "CmdOrCtrl+Shift+T")?)
        .separator()
        .fullscreen()
        .build()
}

fn repo_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Submenu<R>> {
    SubmenuBuilder::new(app, "Repository")
        .item(&item(app, "fetch", "Fetch", "Alt+CmdOrCtrl+F")?)
        .item(&item(app, "pull", "Pull", "CmdOrCtrl+Shift+L")?)
        .item(&item(app, "push", "Push", "CmdOrCtrl+Shift+P")?)
        .item(&item(app, "pull_options", "Pull…", "Alt+Shift+CmdOrCtrl+L")?)
        .item(&item(app, "push_options", "Push…", "Alt+Shift+CmdOrCtrl+P")?)
        .separator()
        .item(&item(app, "stage_selected", "Stage or Unstage Selected", "CmdOrCtrl+S")?)
        .item(&item(app, "stage_all", "Stage or Unstage All", "Alt+Shift+CmdOrCtrl+S")?)
        .item(&item(app, "delete", "Discard Selected…", "Shift+CmdOrCtrl+D")?)
        .item(&item(app, "external_diff", "Open in External Diff Tool", "CmdOrCtrl+D")?)
        .item(&item(app, "stash", "Stash Changes…", "CmdOrCtrl+Shift+S")?)
        .item(&item(app, "new_branch", "New Branch…", "CmdOrCtrl+Shift+B")?)
        .separator()
        .item(&plain(app, "restore_discarded", "Restore Discarded Changes…")?)
        .item(&plain(app, "branch_history", "Branch History…")?)
        .separator()
        .item(&plain(app, "apply_patch", "Apply Patch…")?)
        .item(&flow_menu(app)?)
        .item(&plain(app, "add_submodule", "Add Submodule…")?)
        .item(&plain(app, "update_submodules", "Update All Submodules")?)
        .build()
}

fn flow_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Submenu<R>> {
    SubmenuBuilder::new(app, "Git Flow")
        .item(&plain(app, "flow_feature", "Start Feature…")?)
        .item(&plain(app, "flow_release", "Start Release…")?)
        .item(&plain(app, "flow_hotfix", "Start Hotfix…")?)
        .item(&plain(app, "flow_finish", "Finish Current Branch…")?)
        .separator()
        .item(&plain(app, "flow_setup", "Branch Rules…")?)
        .build()
}

fn window_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Submenu<R>> {
    SubmenuBuilder::new(app, "Window")
        .item(&item(app, "next_tab", "Show Next Tab", "CmdOrCtrl+Shift+]")?)
        .item(&item(app, "prev_tab", "Show Previous Tab", "CmdOrCtrl+Shift+[")?)
        .separator()
        .minimize()
        .maximize()
        .build()
}

pub fn install<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let menu = Menu::with_items(
        app,
        &[&app_menu(app)?, &file_menu(app)?, &edit_menu(app)?, &view_menu(app)?, &repo_menu(app)?, &window_menu(app)?],
    )?;
    app.set_menu(menu)?;
    app.on_menu_event(|app, event| {
        if event.id().0 == "quit" {
            return crate::commands_recover::on_quit(app);
        }
        let _ = app.emit("menu", event.id().0.clone());
    });
    Ok(())
}
