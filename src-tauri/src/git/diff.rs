//! Reads one file's diff and turns it into a display structure.

use super::runner::{run, Access, GitResult};
use serde::Serialize;
use std::path::Path;

/// Diffs larger than this are truncated for display. Until display lines are virtualized, the line count is capped too
/// (so lock-file or generated-code diffs don't push tens of thousands of lines into the DOM and freeze the window).
const MAX_DIFF_BYTES: usize = 4 * 1024 * 1024;
const MAX_DIFF_LINES: usize = 5_000;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum LineKind {
    Context,
    Add,
    Del,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DiffLine {
    pub kind: LineKind,
    pub old_no: Option<u32>,
    pub new_no: Option<u32>,
    pub text: String,
    /// Whether "\ No newline at end of file" follows this line.
    pub no_newline: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Hunk {
    pub header: String,
    pub lines: Vec<DiffLine>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct FileDiff {
    pub path: String,
    pub binary: bool,
    pub new_file: bool,
    pub deleted_file: bool,
    pub truncated: bool,
    pub hunks: Vec<Hunk>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DiffSource {
    /// Working tree ↔ index.
    Unstaged,
    /// Index ↔ HEAD.
    Staged,
    /// New untracked file.
    Untracked,
}

/// Diff options from the display settings. Hunk staging must use the same context line count.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffOptions {
    pub context: u32,
    pub ignore_whitespace: bool,
}

impl Default for DiffOptions {
    fn default() -> Self {
        Self { context: 3, ignore_whitespace: false }
    }
}

impl DiffOptions {
    pub fn unified_arg(&self) -> String {
        format!("--unified={}", self.context.min(100))
    }
}

#[cfg_attr(not(test), allow(dead_code))]
pub fn read(
    repo: &Path,
    path: &str,
    orig_path: Option<&str>,
    source: DiffSource,
) -> GitResult<FileDiff> {
    read_with(repo, path, orig_path, source, DiffOptions::default())
}

pub fn read_with(
    repo: &Path,
    path: &str,
    orig_path: Option<&str>,
    source: DiffSource,
    options: DiffOptions,
) -> GitResult<FileDiff> {
    let unified = options.unified_arg();
    let mut args: Vec<&str> = vec!["diff", "--no-color", "--no-ext-diff", "--patch", &unified];
    if options.ignore_whitespace {
        args.extend(["--ignore-space-change", "--ignore-blank-lines"]);
    }
    let ok_codes: &[i32] = match source {
        DiffSource::Unstaged => {
            args.extend(["--", path]);
            &[0]
        }
        DiffSource::Staged => {
            args.extend(["--cached", "-M", "--"]);
            if let Some(o) = orig_path {
                args.push(o);
            }
            args.push(path);
            &[0]
        }
        DiffSource::Untracked => {
            // --no-index exits with code 1 when there are differences.
            args.extend(["--no-index", "--", "/dev/null", path]);
            &[0, 1]
        }
    };
    let out = run(repo, &args, Access::Read, None, ok_codes)?;
    let mut diff = parse(&out.stdout);
    diff.path = path.to_string();
    Ok(diff)
}

pub fn parse(raw: &[u8]) -> FileDiff {
    let mut diff = FileDiff::default();
    let bytes = if raw.len() > MAX_DIFF_BYTES {
        diff.truncated = true;
        let cut = raw[..MAX_DIFF_BYTES].iter().rposition(|b| *b == b'\n').unwrap_or(MAX_DIFF_BYTES);
        &raw[..cut]
    } else {
        raw
    };
    let text = String::from_utf8_lossy(bytes);

    let mut old_no = 0u32;
    let mut new_no = 0u32;
    let mut in_hunk = false;
    // Conflicted files give a combined diff (`@@@`), so each line has one prefix column per parent (2).
    let mut prefix_width = 1usize;
    let mut line_count = 0usize;

    for raw_line in text.split('\n') {
        let line = raw_line.strip_suffix('\r').unwrap_or(raw_line);
        if in_hunk {
            line_count += 1;
            if line_count > MAX_DIFF_LINES {
                diff.truncated = true;
                break;
            }
        }

        if line.starts_with("@@") {
            prefix_width = line.chars().take_while(|c| *c == '@').count().saturating_sub(1).max(1);
            let (o, n) = parse_hunk_header(line);
            old_no = o;
            new_no = n;
            in_hunk = true;
            diff.hunks.push(Hunk { header: line.to_string(), lines: Vec::new() });
            continue;
        }

        if !in_hunk {
            if line.starts_with("new file mode") {
                diff.new_file = true;
            } else if line.starts_with("deleted file mode") {
                diff.deleted_file = true;
            } else if line.starts_with("Binary files ") || line == "GIT binary patch" {
                diff.binary = true;
            }
            continue;
        }

        // The next file header ends the hunk (only one file is requested, but be defensive).
        if line.starts_with("diff --git ") {
            in_hunk = false;
            continue;
        }

        let Some(hunk) = diff.hunks.last_mut() else { continue };
        if line.starts_with('\\') {
            if let Some(last) = hunk.lines.last_mut() {
                last.no_newline = true;
            }
            continue;
        }
        let Some((kind, text)) = classify(line, prefix_width) else { continue };
        let (old, new) = match kind {
            LineKind::Add => (None, Some(new_no)),
            LineKind::Del => (Some(old_no), None),
            LineKind::Context => (Some(old_no), Some(new_no)),
        };
        old_no += u32::from(old.is_some());
        new_no += u32::from(new.is_some());
        hunk.lines.push(DiffLine { kind, old_no: old, new_no: new, text: text.to_string(), no_newline: false });
    }

    diff
}

/// Determines the kind from the line prefix (usually 1 column, 2 for combined diff). + in any column is an add, - a delete.
fn classify(line: &str, width: usize) -> Option<(LineKind, &str)> {
    let cut = line.char_indices().nth(width).map(|(i, _)| i).unwrap_or(line.len());
    let (prefix, text) = line.split_at(cut);
    if prefix.chars().count() < width || !prefix.chars().all(|c| matches!(c, '+' | '-' | ' ')) {
        return None;
    }
    let kind = if prefix.contains('+') {
        LineKind::Add
    } else if prefix.contains('-') {
        LineKind::Del
    } else {
        LineKind::Context
    };
    Some((kind, text))
}

/// Reads the start line numbers (a, c) from `@@ -a,b +c,d @@ ...`.
fn parse_hunk_header(line: &str) -> (u32, u32) {
    let mut old = 0;
    let mut new = 0;
    for part in line.split(' ') {
        if let Some(v) = part.strip_prefix('-') {
            old = v.split(',').next().and_then(|n| n.parse().ok()).unwrap_or(old);
        } else if let Some(v) = part.strip_prefix('+') {
            new = v.split(',').next().and_then(|n| n.parse().ok()).unwrap_or(new);
        }
    }
    (old, new)
}
