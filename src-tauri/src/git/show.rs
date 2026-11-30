//! One commit's contents: changed file list, per-file diff, full message.
//! Merge commits are compared with the first parent (what the merge brought into the branch).

use super::diff::{self, DiffOptions, FileDiff};
use super::runner::{git, Access, GitError, GitResult};
use super::status::{ChangeKind, FileChange};
use std::path::Path;

/// Accepts commit hashes only, so option-like values never reach git.
fn check_oid(oid: &str) -> GitResult<()> {
    let ok = (4..=64).contains(&oid.len()) && oid.chars().all(|c| c.is_ascii_hexdigit());
    if ok { Ok(()) } else { Err(GitError::new(format!("Not a commit id: {oid}"))) }
}

pub fn files(repo: &Path, oid: &str) -> GitResult<Vec<FileChange>> {
    check_oid(oid)?;
    let out = git(
        repo,
        &["show", "--format=", "--name-status", "-z", "-M", "--diff-merges=first-parent", oid],
        Access::Read,
    )?;
    Ok(parse_name_status(&out.text()))
}

pub fn file_diff(
    repo: &Path,
    oid: &str,
    path: &str,
    orig_path: Option<&str>,
    options: DiffOptions,
) -> GitResult<FileDiff> {
    check_oid(oid)?;
    let unified = options.unified_arg();
    let mut args = vec!["show", "--format=", "--no-color", "--no-ext-diff", "--patch", "-M", &unified];
    if options.ignore_whitespace {
        args.extend(["--ignore-space-change", "--ignore-blank-lines"]);
    }
    args.extend(["--diff-merges=first-parent", oid, "--"]);
    if let Some(o) = orig_path {
        args.push(o);
    }
    args.push(path);
    let out = git(repo, &args, Access::Read)?;
    let mut d = diff::parse(&out.stdout);
    d.path = path.to_string();
    Ok(d)
}

pub fn message(repo: &Path, oid: &str) -> GitResult<String> {
    check_oid(oid)?;
    let out = git(repo, &["show", "-s", "--format=%B", oid], Access::Read)?;
    Ok(out.text().trim_end().to_string())
}

/// Reads the `M\0path\0` and `R100\0old\0new\0` forms.
pub fn parse_name_status(text: &str) -> Vec<FileChange> {
    let mut tokens = text.split('\0').filter(|t| !t.is_empty());
    let mut files = Vec::new();
    while let Some(raw) = tokens.next() {
        // --format= can leave a newline before the first token.
        let code = raw.trim_matches('\n');
        if code.is_empty() {
            continue;
        }
        let letter = code.chars().next().unwrap_or('M');
        let kind = match letter {
            'A' => ChangeKind::Added,
            'D' => ChangeKind::Deleted,
            'R' => ChangeKind::Renamed,
            'C' => ChangeKind::Copied,
            'T' => ChangeKind::Typechange,
            _ => ChangeKind::Modified,
        };
        let (orig_path, path) = if matches!(letter, 'R' | 'C') {
            let old = tokens.next().map(str::to_string);
            (old, tokens.next().unwrap_or_default().to_string())
        } else {
            (None, tokens.next().unwrap_or_default().to_string())
        };
        files.push(FileChange { path, orig_path, kind, conflict: None });
    }
    files
}
