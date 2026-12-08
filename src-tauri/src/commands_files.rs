//! File view and edit commands: list, read (working tree or at a commit), save, blame.

use crate::commands::blocking;
use crate::git::blame::{self, BlameGroup};
use crate::git::files::{self, GrepHit, GrepOptions, RepoFile};
use crate::git::GitResult;
use crate::workfile::{self, FileContent};
use std::path::PathBuf;

/// Caps the count even when there are very many files (so the tree can cope).
const MAX_FILES: usize = 200_000;

#[tauri::command]
pub async fn list_files(repo: String, rev: Option<String>) -> GitResult<Vec<RepoFile>> {
    blocking(move || files::list(&PathBuf::from(repo), rev.as_deref(), MAX_FILES)).await
}

/// Without rev, the file in the working tree (possibly editable); with rev, the file at that commit (read-only).
#[tauri::command]
pub async fn read_file(repo: String, path: String, rev: Option<String>) -> GitResult<FileContent> {
    blocking(move || {
        let root = PathBuf::from(repo);
        let Some(rev) = rev else { return workfile::read(&root, &path) };
        let (size, bytes) = files::blob(&root, &rev, &path)?;
        Ok(match bytes {
            Some(bytes) => workfile::content_from_bytes(&bytes, false),
            None => workfile::too_large(size),
        })
    })
    .await
}

/// Saves edited text. Refuses with code 409 if the disk changed since it was opened.
#[tauri::command]
pub async fn save_file(repo: String, path: String, text: String, expected_hash: String, line_ending: String, bom: bool) -> GitResult<FileContent> {
    blocking(move || workfile::save(&PathBuf::from(repo), &path, &text, &expected_hash, &line_ending, bom)).await
}

/// An image file for the preview (working tree, index or a commit), base64 with its MIME type.
#[tauri::command]
pub async fn read_image(repo: String, path: String, at: crate::image::At) -> GitResult<crate::image::ImageData> {
    blocking(move || crate::image::read(&PathBuf::from(repo), &path, &at)).await
}

#[tauri::command]
pub async fn blame_file(repo: String, path: String, rev: Option<String>) -> GitResult<Vec<BlameGroup>> {
    blocking(move || blame::blame(&PathBuf::from(repo), &path, rev.as_deref())).await
}

/// Searches file contents (the file view's find panel and find field). From 2 characters, up to 1000 lines.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn grep_files(
    repo: String,
    query: String,
    rev: Option<String>,
    case_sensitive: Option<bool>,
    whole_word: Option<bool>,
    regex: Option<bool>,
    path: Option<String>,
) -> GitResult<Vec<GrepHit>> {
    let opts = GrepOptions { case_sensitive: case_sensitive.unwrap_or(false), whole_word: whole_word.unwrap_or(false), regex: regex.unwrap_or(false), path };
    blocking(move || files::grep(&PathBuf::from(repo), &query, rev.as_deref(), &opts, 1000)).await
}

/// Definitions of name (⌘+click). Those in the current file (from) first. Matches by name only, so there may be several candidates.
#[tauri::command]
pub async fn find_definitions(repo: String, name: String, rev: Option<String>, from: Option<String>) -> GitResult<Vec<crate::navigate::Definition>> {
    blocking(move || crate::navigate::find(&PathBuf::from(repo), name.trim(), rev.as_deref(), from.as_deref(), 100)).await
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalFile {
    pub content: FileContent,
    /// package:flutter/src/… or dart:core/….
    pub label: String,
}

/// Reads a file outside the repository (this project's pub packages, Flutter/Dart SDK) read-only. For when go to definition leads outside.
#[tauri::command]
pub async fn read_external_file(repo: String, path: String) -> GitResult<ExternalFile> {
    blocking(move || {
        let (root, file) = (PathBuf::from(repo), PathBuf::from(&path));
        let refused = || crate::git::GitError::new("That file isn't part of this project's packages.");
        let cfg = crate::dart_packages::config_for(&root, &file).ok_or_else(refused)?;
        if !file.is_absolute() || !crate::dart_packages::is_allowed(&cfg, &file) {
            return Err(refused());
        }
        let bytes = std::fs::read(&file)?;
        Ok(ExternalFile { content: workfile::content_from_bytes(&bytes, false), label: crate::dart_packages::label_of(&cfg, &file) })
    })
    .await
}

/// Prebuilds the go-to-definition index of outside packages (when the file view opens). Gets the one-time few-second job done before the first ⌘+click.
#[tauri::command]
pub fn warm_definitions(repo: String) {
    std::thread::spawn(move || {
        if let Some(cfg) = crate::dart_packages::config_for(&PathBuf::from(&repo), std::path::Path::new("pubspec.yaml")) {
            crate::dart_packages::type_index(&cfg);
        }
    });
}

/// Where this branch started from a base branch (picked, or found), and the files it has changed since.
#[tauri::command]
pub async fn branch_start(repo: String, base: Option<String>) -> GitResult<crate::git::branch_start::BranchStart> {
    blocking(move || crate::git::branch_start::find(&PathBuf::from(repo), base.as_deref())).await
}
