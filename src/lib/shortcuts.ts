// Command ids and shortcuts. ids match the macOS menu (src-tauri/src/menu.rs).
export type CommandId =
  | "settings" | "open_repo" | "close_repo" | "open_file"
  | "view_changes" | "view_history" | "view_files" | "search" | "refresh" | "toggle_tree"
  | "fetch" | "pull" | "push" | "pull_options" | "push_options" | "stage_all" | "stash" | "new_branch"
  | "history_all" | "history_current" | "next_tab" | "prev_tab" | "toggle_sidebar" | "clone_repo" | "find" | "find_in_file" | "go_back"
  | "delete" | "stage_selected" | "restore_discarded" | "branch_history" | "add_submodule" | "update_submodules" | "apply_patch"
  | "flow_setup" | "flow_feature" | "flow_release" | "flow_hotfix" | "flow_finish" | "remove_repo"
  | "commit" | "commit_push" | "copy_selection" | "external_diff";

export interface CommandSpec {
  id: CommandId;
  label: string;
  group: "App" | "View" | "Repository";
  /** Key pressed with the modifier (⌘/Ctrl). Without one, runs only from the palette. */
  key?: string;
  shift?: boolean;
  /** Also with ⌥ (Windows: Alt). */
  alt?: boolean;
}

export const COMMANDS: CommandSpec[] = [
  { id: "search", label: "Search everywhere", group: "App", key: "t" },
  { id: "settings", label: "Settings", group: "App", key: "," },
  { id: "open_repo", label: "Open repository", group: "App", key: "o" },
  { id: "clone_repo", label: "Clone repository", group: "App", key: "n" },
  { id: "close_repo", label: "Close tab", group: "App", key: "w" },
  { id: "next_tab", label: "Next tab", group: "App" },
  { id: "prev_tab", label: "Previous tab", group: "App" },
  { id: "view_changes", label: "Show changes", group: "View", key: "1" },
  { id: "view_history", label: "Show history", group: "View", key: "2" },
  { id: "view_files", label: "Show files", group: "View", key: "3" },
  { id: "toggle_sidebar", label: "Show or hide sidebar", group: "View", key: "s", alt: true },
  { id: "find", label: "Find in files", group: "View", key: "f", shift: true },
  { id: "find_in_file", label: "Find in this file / filter commits", group: "View", key: "f" },
  { id: "go_back", label: "Go back (after jumping to a definition)", group: "View", key: "[" },
  { id: "history_current", label: "History of the current branch", group: "View" },
  { id: "history_all", label: "History of all branches", group: "View" },
  { id: "toggle_tree", label: "Show files as tree or list", group: "View", key: "t", shift: true },
  { id: "refresh", label: "Refresh", group: "View", key: "r" },
  { id: "open_file", label: "Open selected file in editor", group: "View", key: "o", shift: true, alt: true },
  { id: "fetch", label: "Fetch", group: "Repository", key: "f", alt: true },
  { id: "pull", label: "Pull", group: "Repository", key: "l", shift: true },
  { id: "push", label: "Push", group: "Repository", key: "p", shift: true },
  // Also ⌥-click on the toolbar's Pull and Push: the options dialog even when Settings says not to ask.
  { id: "pull_options", label: "Pull with options (remote branch, rebase, stash)…", group: "Repository", key: "l", shift: true, alt: true },
  { id: "push_options", label: "Push with options (remote, name, tags, force)…", group: "Repository", key: "p", shift: true, alt: true },
  { id: "stage_all", label: "Stage all (or unstage all when nothing is left to stage)", group: "Repository", key: "s", shift: true, alt: true },
  { id: "stash", label: "Stash changes", group: "Repository", key: "s", shift: true },
  { id: "new_branch", label: "New branch", group: "Repository", key: "b", shift: true },
  // ⌘↵, ⌘⇧↵, ⌘⌫, ⌘C, ↵ and ⌫ are context keys (ShortcutContext), not here: text fields keep their own meaning.
  // Changes view: ⌘S and ↵ stage or unstage, ⌘⇧D and ⌫ discard, ⌘D opens the external diff tool. ⌘↵ and
  // ⌘⇧↵ commit (and push) from anywhere in the view. In the code editor ⌘S saves.
  { id: "stage_selected", label: "Stage or unstage the selected file or lines", group: "Repository", key: "s" },
  { id: "external_diff", label: "Open the selected file in the external diff tool", group: "Repository", key: "d" },
  { id: "commit", label: "Commit", group: "Repository" },
  { id: "commit_push", label: "Commit and push", group: "Repository" },
  { id: "restore_discarded", label: "Restore discarded changes…", group: "Repository" },
  { id: "branch_history", label: "Branch history (undo a reset, amend or rebase)…", group: "Repository" },
  { id: "apply_patch", label: "Apply patch…", group: "Repository" },
  { id: "remove_repo", label: "Remove this repository from Sprig (files stay)…", group: "Repository" },
  { id: "add_submodule", label: "Add submodule…", group: "Repository" },
  { id: "flow_setup", label: "Git Flow: set up or change the branch rules…", group: "Repository" },
  { id: "flow_feature", label: "Git Flow: start a feature…", group: "Repository" },
  { id: "flow_release", label: "Git Flow: start a release…", group: "Repository" },
  { id: "flow_hotfix", label: "Git Flow: start a hotfix…", group: "Repository" },
  { id: "flow_finish", label: "Git Flow: finish the current branch…", group: "Repository" },
  { id: "update_submodules", label: "Update all submodules", group: "Repository" },
  { id: "delete", label: "Discard the selected file or lines (unstage staged ones)", group: "Repository", key: "d", shift: true },
];

export const IS_MAC = typeof navigator !== "undefined" && navigator.userAgent.includes("Mac");

/** Whether running inside the Tauri app (false for the dev server's fake backend, which attaches after this module loads). */
export const IS_TAURI = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** In the macOS app the menu bar receives shortcuts and sends them as "menu" events. Elsewhere, key input is watched directly. */
export const HAS_NATIVE_MENU = IS_MAC && typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** The Windows app: no native title bar (WindowControls draws the buttons), and on Windows 11 a translucent backdrop. */
export const IS_WINDOWS_APP = IS_TAURI && navigator.userAgent.includes("Windows");

export function formatKeys(key: string, shift = false, alt = false): string {
  const k = key.length === 1 ? key.toUpperCase() : key;
  if (IS_MAC) return `${alt ? "⌥" : ""}${shift ? "⇧" : ""}⌘${k}`;
  return `Ctrl+${alt ? "Alt+" : ""}${shift ? "Shift+" : ""}${k}`;
}

/** Jump to the nth tab: ⌃1–⌃9 on macOS, Alt+1–9 on Windows (where Ctrl+digit already switches views). */
export function tabKeyLabel(n: number): string {
  return IS_MAC ? `⌃${n}` : `Alt+${n}`;
}

/** Whether this key press asks for a tab by position. Returns the 0-based index, or null. */
export function matchTabNumber(e: KeyboardEvent): number | null {
  const mod = IS_MAC ? e.ctrlKey && !e.altKey : e.altKey && !e.ctrlKey;
  if (!mod || e.metaKey || e.shiftKey || !/^Digit[1-9]$/.test(e.code)) return null;
  return Number(e.code.slice(5)) - 1;
}

/** ⌘⌫ on macOS, Ctrl+Backspace on Windows. */
export const DELETE_KEYS = IS_MAC ? "⌘⌫" : "Ctrl+Backspace";
/** ⌘↵ on macOS, Ctrl+Enter on Windows. */
export const STAGE_KEYS = IS_MAC ? "⌘↵" : "Ctrl+Enter";

export function keyLabel(id: string): string {
  const spec = COMMANDS.find((c) => c.id === id);
  return spec?.key ? formatKeys(spec.key, spec.shift, spec.alt) : "";
}

/** Pressed key. With ⌥, e.key becomes another character (ƒ etc.), so letter and digit keys are read by position (e.code). */
function pressedKey(e: KeyboardEvent): string {
  if (e.code.startsWith("Key")) return e.code.slice(3).toLowerCase();
  if (e.code.startsWith("Digit")) return e.code.slice(5);
  return e.key.toLowerCase();
}

export function matchShortcut(e: KeyboardEvent): CommandId | null {
  const mod = IS_MAC ? e.metaKey : e.ctrlKey;
  if (!mod) return null;
  const key = pressedKey(e);
  const hit = COMMANDS.find((c) => c.key === key && !!c.shift === e.shiftKey && !!c.alt === e.altKey);
  return hit?.id ?? null;
}
