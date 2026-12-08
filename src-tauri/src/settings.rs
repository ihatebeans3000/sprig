//! App settings and account list. Kept in a JSON file in the app settings folder.
//! Account tokens are not kept here (stored in the git credential helper).

use crate::git::GitError;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// Empty means git on PATH.
    pub git_path: String,
    /// "current" or "all".
    pub history_scope: String,
    pub diff_context: u32,
    pub ignore_whitespace: bool,
    pub pull_rebase: bool,
    /// 0 turns it off.
    pub auto_fetch_minutes: u32,
    pub font_size: u32,
    pub confirm_discard: bool,
    /// Ask before fetch, pull, push, applying a stash, cherry-pick and prune (automatic fetch never asks).
    pub confirm_git_actions: bool,
    /// Look for a newer release now and then (release builds only).
    pub auto_update: bool,
    pub tree_view: bool,
    /// Command for opening files (e.g. code, cursor, idea). Empty means the OS default app.
    pub editor_command: String,
    /// macOS window opacity (%). Sidebar, toolbar and tab bar. Lower lets more of the blurred background show through.
    pub chrome_opacity: u32,
    /// macOS window opacity (%). Change list, diff, history and the start screen.
    pub content_opacity: u32,
    /// Theme preset id (sprig-night, graphite, midnight, paper).
    pub theme: String,
    /// Colors laid over the preset. Keys: accent, bgApp, bgDeep, text, added, modified, deleted, conflict. Values are #rrggbb.
    pub color_overrides: BTreeMap<String, String>,
    /// Empty means bundled Pretendard.
    pub ui_font: String,
    /// Empty means bundled JetBrains Mono.
    pub mono_font: String,
    pub code_font_size: u32,
    pub tab_size: u32,
    /// compact, regular, comfortable.
    pub density: String,
    pub corner_radius: u32,
    pub sidebar_width: u32,
    /// "gravatar": Gravatar or GitHub avatar (initials if none), "initials": initials only (no outside requests).
    pub author_pictures: String,
    /// Commit graph: palette (sprig, vivid, pastel, earth, mono), line shape (curved, angular, metro), weight (thin, regular, bold).
    pub graph_palette: String,
    pub graph_style: String,
    pub graph_thickness: String,
    /// Gap between commit graph lanes (px).
    pub graph_lane_gap: u32,
    /// History order: "date" (time order, branches interleave) or "topo" (each branch's commits kept together).
    pub graph_order: String,
    /// Link URL for #123 in commit messages. {id} becomes the number (e.g. https://redmine.example.com/issues/{id}).
    pub issue_url: String,
    /// Diff syntax highlighting.
    pub syntax_highlight: bool,
    /// Height (%) of the commit list in the history view. The rest is commit details.
    pub history_split: u32,
    /// Width (px) of the file list in changes and commit details.
    pub file_list_width: u32,
    /// Repository path → refs hidden from history (refs/heads/x or patterns like refs/heads/feature/*).
    pub hidden_refs: BTreeMap<String, Vec<String>>,
    /// Blur radius behind macOS windows (px). 0 means no blur.
    pub blur_radius: u32,
    /// Windows 11 window backdrop: acrylic (see-through, blurred), mica (tinted by the desktop) or solid.
    pub window_backdrop: String,
    /// Open repository tabs (repository roots, in display order). None means never set yet (filled from recent repositories).
    pub repo_tabs: Option<Vec<String>>,
    /// Whether the sidebar is collapsed (⌘S).
    pub sidebar_collapsed: bool,
    /// Parent folder of the last clone. Empty means the parent folder of the most recent repository.
    pub clone_folder: String,
    /// Height (px) of the info strip above commit details. 0 fits the content (up to 260px).
    pub detail_info_height: u32,
    /// What the Files view marks changes against: "commit" (the last commit) or "branch" (where the branch started).
    pub files_compare: String,
    /// Repository path → the branch picked to compare with (none: found from Git Flow or the remote's default branch).
    pub compare_bases: BTreeMap<String, String>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            git_path: String::new(),
            history_scope: "all".into(),
            diff_context: 3,
            ignore_whitespace: false,
            pull_rebase: false,
            auto_fetch_minutes: 10,
            font_size: 13,
            confirm_discard: true,
            confirm_git_actions: true,
            auto_update: true,
            tree_view: false,
            editor_command: String::new(),
            chrome_opacity: 55,
            content_opacity: 100,
            theme: "sprig-night".into(),
            color_overrides: BTreeMap::new(),
            ui_font: String::new(),
            mono_font: String::new(),
            code_font_size: 12,
            tab_size: 4,
            density: "regular".into(),
            corner_radius: 6,
            sidebar_width: 260,
            author_pictures: "gravatar".into(),
            graph_palette: "sprig".into(),
            graph_style: "curved".into(),
            graph_thickness: "regular".into(),
            graph_lane_gap: 14,
            graph_order: "date".into(),
            issue_url: String::new(),
            syntax_highlight: true,
            history_split: 40,
            file_list_width: 340,
            hidden_refs: BTreeMap::new(),
            blur_radius: 24,
            window_backdrop: "acrylic".into(),
            repo_tabs: None,
            sidebar_collapsed: false,
            clone_folder: String::new(),
            detail_info_height: 0,
            files_compare: "commit".into(),
            compare_bases: BTreeMap::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    /// "github", "gitlab", "other".
    pub provider: String,
    pub host: String,
    pub username: String,
}

fn read_json<T: for<'de> Deserialize<'de> + Default>(file: &Path) -> T {
    std::fs::read_to_string(file).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

fn write_json<T: Serialize>(dir: &Path, name: &str, value: &T) -> Result<(), GitError> {
    std::fs::create_dir_all(dir)?;
    let json = serde_json::to_string_pretty(value).map_err(|e| GitError::new(e.to_string()))?;
    std::fs::write(dir.join(name), json)?;
    Ok(())
}

pub fn load(dir: &PathBuf) -> Settings {
    read_json(&dir.join("settings.json"))
}

pub fn save(dir: &PathBuf, settings: &Settings) -> Result<(), GitError> {
    write_json(dir, "settings.json", settings)
}

pub fn load_accounts(dir: &PathBuf) -> Vec<Account> {
    read_json(&dir.join("accounts.json"))
}

pub fn save_accounts(dir: &PathBuf, accounts: &[Account]) -> Result<(), GitError> {
    write_json(dir, "accounts.json", &accounts)
}

#[cfg(test)]
mod tests {
    use super::Settings;

    /// Keys of DEFAULT_SETTINGS in the frontend (one `key: value,` per line).
    fn frontend_keys() -> Vec<String> {
        let src = include_str!("../../src/lib/apiApp.ts");
        let block = src.split("export const DEFAULT_SETTINGS").nth(1).expect("DEFAULT_SETTINGS").split("\n};").next().unwrap_or("");
        block.lines().skip(1).filter_map(|l| l.trim().split_once(':').map(|(k, _)| k.trim().to_string())).collect()
    }

    /// A setting missing here is dropped on save (serde ignores unknown keys), so switching it off wouldn't stick.
    #[test]
    fn keeps_every_frontend_setting() {
        let value = serde_json::to_value(Settings::default()).unwrap();
        let stored = value.as_object().unwrap();
        let missing: Vec<String> = frontend_keys().into_iter().filter(|k| !stored.contains_key(k)).collect();
        assert!(frontend_keys().len() > 20, "parsed too few keys");
        assert!(missing.is_empty(), "not kept by Settings: {missing:?}");
    }

    #[test]
    fn turning_off_git_confirms_survives_a_round_trip() {
        let s: Settings = serde_json::from_str(r#"{"confirmGitActions": false}"#).unwrap();
        assert!(!s.confirm_git_actions);
        assert!(Settings::default().confirm_git_actions);
        assert_eq!(serde_json::to_value(&s).unwrap()["confirmGitActions"], false);
    }
}
