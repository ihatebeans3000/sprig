//! Line-level stage / unstage / discard. Builds a patch holding only the selected lines of the diff the user saw
//! and applies it with one `git apply`, so a partial failure can't leave half the lines applied.
//!
//! Stage (applied forward to the index): unselected `+` lines are dropped, unselected `-` lines become context.
//! Unstage / discard (applied with --reverse): unselected `+` lines become context, unselected `-` lines are dropped.
//! Under these rules the side git matches against keeps its start and count, so that half of the header is copied
//! verbatim and only the other half is recomputed. Only the prefix byte changes, so CRLF line endings survive.

use super::diff::DiffOptions;
use super::runner::{git, run, Access, GitError, GitResult};
use super::worktree::HunkAction;
use serde::Deserialize;
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

/// One selected line as the user saw it. kind and text guard against a diff that changed since it was shown.
#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LinePick {
    pub hunk: usize,
    /// Index within the hunk's lines, not counting "\ No newline at end of file" markers.
    pub line: usize,
    /// "add" or "del".
    pub kind: String,
    pub text: String,
    /// The hunk's "@@ ... @@" line as shown.
    pub header: String,
}

const STALE: &str = "That part of the file has changed. Refresh and try again.";

/// Strips the line ending (\n and a \r before it) and decodes for comparison with what the frontend showed.
fn shown(bytes: &[u8]) -> String {
    let b = bytes.strip_suffix(b"\n").unwrap_or(bytes);
    let b = b.strip_suffix(b"\r").unwrap_or(b);
    String::from_utf8_lossy(b).into_owned()
}

/// File header bytes and each hunk's raw lines (header line first).
fn split_hunks(raw: &[u8]) -> (Vec<u8>, Vec<Vec<&[u8]>>) {
    let mut header = Vec::new();
    let mut hunks: Vec<Vec<&[u8]>> = Vec::new();
    for line in raw.split_inclusive(|b| *b == b'\n') {
        if line.starts_with(b"@@") {
            hunks.push(vec![line]);
        } else if let Some(h) = hunks.last_mut() {
            h.push(line);
        } else {
            header.extend_from_slice(line);
        }
    }
    (header, hunks)
}

/// (start, count) pairs from `@@ -a[,b] +c[,d] @@`. A missing count means 1.
fn parse_ranges(header: &str) -> Option<((u32, u32), (u32, u32))> {
    let mut parts = header.split(' ').skip(1);
    let range = |s: &str| -> Option<(u32, u32)> {
        let mut it = s[1..].splitn(2, ',');
        let start = it.next()?.parse().ok()?;
        let count = it.next().map(|c| c.parse().ok()).unwrap_or(Some(1))?;
        Some((start, count))
    };
    let old = range(parts.next().filter(|p| p.starts_with('-'))?)?;
    let new = range(parts.next().filter(|p| p.starts_with('+'))?)?;
    Some((old, new))
}

/// Start of the recomputed side: the first line of the range, or the line before it when the range is empty.
fn start_of(kept: (u32, u32), count: u32, delta: i64) -> u32 {
    let first = if kept.1 > 0 { kept.0 } else { kept.0 + 1 } as i64 + delta;
    (if count > 0 { first } else { first - 1 }).max(0) as u32
}

/// Checks the picks against the regenerated hunk, then rewrites its body. Returns the body and (old, new) line counts.
fn filter_body(lines: &[&[u8]], picked: &BTreeSet<usize>, reverse: bool) -> (Vec<u8>, u32, u32) {
    let (mut body, mut old, mut new, mut index, mut last_kept) = (Vec::new(), 0u32, 0u32, 0usize, false);
    for line in lines {
        if line.starts_with(b"\\") {
            if last_kept { body.extend_from_slice(line); }
            continue;
        }
        let selected = picked.contains(&index);
        index += 1;
        let out: Option<u8> = match line.first() {
            Some(b'+') if selected => Some(b'+'),
            Some(b'-') if selected => Some(b'-'),
            Some(b'+') => if reverse { Some(b' ') } else { None },
            Some(b'-') => if reverse { None } else { Some(b' ') },
            _ => Some(b' '),
        };
        last_kept = out.is_some();
        let Some(prefix) = out else { continue };
        old += u32::from(prefix != b'+');
        new += u32::from(prefix != b'-');
        body.push(prefix);
        body.extend_from_slice(&line[1..]);
    }
    (body, old, new)
}

/// Whether every pick still points at a line of the same kind and text under the same hunk header.
fn picks_match(hunks: &[Vec<&[u8]>], picks: &[LinePick]) -> bool {
    picks.iter().all(|p| {
        let Some(h) = hunks.get(p.hunk) else { return false };
        let real: Vec<&&[u8]> = h[1..].iter().filter(|l| !l.starts_with(b"\\")).collect();
        let want = if p.kind == "add" { b'+' } else if p.kind == "del" { b'-' } else { return false };
        shown(h[0]) == p.header && real.get(p.line).is_some_and(|l| l.first() == Some(&want) && shown(&l[1..]) == p.text)
    })
}

/// The patch holding only the picked lines. reverse: built for `git apply --reverse` (unstage, discard).
pub fn build_patch(raw: &[u8], picks: &[LinePick], reverse: bool) -> GitResult<Vec<u8>> {
    let (header, hunks) = split_hunks(raw);
    if !picks_match(&hunks, picks) {
        return Err(GitError::new(STALE));
    }
    let mut by_hunk: BTreeMap<usize, BTreeSet<usize>> = BTreeMap::new();
    picks.iter().for_each(|p| { by_hunk.entry(p.hunk).or_default().insert(p.line); });
    let (mut patch, mut delta) = (header, 0i64);
    for (h, picked) in by_hunk {
        let lines = &hunks[h];
        let head = shown(lines[0]);
        let (old_r, new_r) = parse_ranges(&head).ok_or_else(|| GitError::new(STALE))?;
        let (body, old, new) = filter_body(&lines[1..], &picked, reverse);
        let rest = head.splitn(4, ' ').nth(3).unwrap_or("@@");
        let ranges = if reverse {
            format!("-{},{} +{},{}", start_of(new_r, old, delta), old, new_r.0, new_r.1)
        } else {
            format!("-{},{} +{},{}", old_r.0, old_r.1, start_of(old_r, new, delta), new)
        };
        delta += if reverse { old as i64 - new as i64 } else { new as i64 - old as i64 };
        patch.extend_from_slice(format!("@@ {ranges} {rest}\n").as_bytes());
        patch.extend_from_slice(&body);
    }
    Ok(patch)
}

/// Whether the diff creates or deletes the file (its header says so). Partial lines can't keep such a header valid.
fn is_whole_file(raw: &[u8]) -> bool {
    raw.split(|b| *b == b'\n')
        .take_while(|l| !l.starts_with(b"@@"))
        .any(|l| l.starts_with(b"new file mode") || l.starts_with(b"deleted file mode"))
}

/// Applies the picked lines. Untracked, new, deleted and renamed files are whole-file only (the caller refuses them).
pub fn apply_lines(repo: &Path, path: &str, picks: &[LinePick], action: HunkAction, context: u32) -> GitResult<()> {
    if picks.is_empty() {
        return Err(GitError::new("Select changed lines first."));
    }
    let unified = DiffOptions { context, ignore_whitespace: false }.unified_arg();
    let mut diff_args = vec!["diff", "--no-color", "--no-ext-diff", "--patch", &unified];
    if action == HunkAction::Unstage {
        diff_args.push("--cached");
    }
    diff_args.extend(["--", path]);
    let raw = git(repo, &diff_args, Access::Read)?.stdout;
    if is_whole_file(&raw) {
        return Err(GitError::new("Lines of a new or deleted file can't be picked one by one. Use the whole file."));
    }
    let patch = build_patch(&raw, picks, action != HunkAction::Stage)?;
    let mut apply: Vec<&str> = vec!["apply", "--whitespace=nowarn"];
    if action != HunkAction::Discard { apply.push("--cached"); }
    if action != HunkAction::Stage { apply.push("--reverse"); }
    if context == 0 { apply.push("--unidiff-zero"); }
    apply.push("-");
    run(repo, &apply, Access::Write, Some(&patch), &[0]).map(|_| ())
}
