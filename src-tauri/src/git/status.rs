//! `git status --porcelain=v2 --branch -z` parser.

use super::runner::{git, Access, GitResult};
use super::worktree::{self, Operation};
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ChangeKind {
    Modified,
    Added,
    Deleted,
    Renamed,
    Copied,
    Typechange,
    Untracked,
    Conflicted,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FileChange {
    pub path: String,
    /// Previous path when renamed.
    pub orig_path: Option<String>,
    pub kind: ChangeKind,
    /// XY code of a conflicted file (e.g. "UU", "AA").
    pub conflict: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct HeadState {
    /// Current branch name. None for a detached HEAD.
    pub branch: Option<String>,
    pub oid: Option<String>,
    pub detached: bool,
    /// No commits yet.
    pub unborn: bool,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
}

#[derive(Debug, Clone, Serialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub head: HeadState,
    /// In-progress operation (merge, rebase, etc.).
    pub operation: Option<Operation>,
    pub staged: Vec<FileChange>,
    pub unstaged: Vec<FileChange>,
    pub conflicted: Vec<FileChange>,
}

pub fn read(repo: &Path) -> GitResult<Status> {
    let out = git(
        repo,
        &[
            "status",
            "--porcelain=v2",
            "--branch",
            "-z",
            "--untracked-files=all",
            "--ignore-submodules=dirty",
        ],
        Access::Read,
    )?;
    let mut st = parse(&out.stdout);
    st.operation = worktree::operation(repo).unwrap_or(None);
    Ok(st)
}

fn kind_of(c: char) -> Option<ChangeKind> {
    match c {
        'M' => Some(ChangeKind::Modified),
        'A' => Some(ChangeKind::Added),
        'D' => Some(ChangeKind::Deleted),
        'R' => Some(ChangeKind::Renamed),
        'C' => Some(ChangeKind::Copied),
        'T' => Some(ChangeKind::Typechange),
        _ => None,
    }
}

pub fn parse(raw: &[u8]) -> Status {
    let text = String::from_utf8_lossy(raw);
    let mut tokens = text.split('\0').filter(|t| !t.is_empty());
    let mut st = Status::default();

    while let Some(tok) = tokens.next() {
        if let Some(header) = tok.strip_prefix("# ") {
            parse_header(header, &mut st.head);
            continue;
        }
        let (tag, rest) = tok.split_at(1);
        let rest = rest.strip_prefix(' ').unwrap_or(rest);
        match tag {
            "1" => {
                // XY sub mH mI mW hH hI path
                let f: Vec<&str> = rest.splitn(8, ' ').collect();
                if f.len() < 8 {
                    continue;
                }
                push_xy(&mut st, f[0], f[7].to_string(), None);
            }
            "2" => {
                // XY sub mH mI mW hH hI Xscore path  (+ next token is the original path)
                let f: Vec<&str> = rest.splitn(9, ' ').collect();
                if f.len() < 9 {
                    continue;
                }
                let orig = tokens.next().map(str::to_string);
                push_xy(&mut st, f[0], f[8].to_string(), orig);
            }
            "u" => {
                // XY sub m1 m2 m3 mW h1 h2 h3 path
                let f: Vec<&str> = rest.splitn(10, ' ').collect();
                if f.len() < 10 {
                    continue;
                }
                st.conflicted.push(FileChange {
                    path: f[9].to_string(),
                    orig_path: None,
                    kind: ChangeKind::Conflicted,
                    conflict: Some(f[0].to_string()),
                });
            }
            "?" => st.unstaged.push(FileChange {
                path: rest.to_string(),
                orig_path: None,
                kind: ChangeKind::Untracked,
                conflict: None,
            }),
            _ => {}
        }
    }
    st
}

fn push_xy(st: &mut Status, xy: &str, path: String, orig: Option<String>) {
    let mut chars = xy.chars();
    let x = chars.next().unwrap_or('.');
    let y = chars.next().unwrap_or('.');
    if let Some(kind) = kind_of(x) {
        let orig_path = if matches!(kind, ChangeKind::Renamed | ChangeKind::Copied) {
            orig.clone()
        } else {
            None
        };
        st.staged.push(FileChange { path: path.clone(), orig_path, kind, conflict: None });
    }
    if let Some(kind) = kind_of(y) {
        st.unstaged.push(FileChange { path, orig_path: None, kind, conflict: None });
    }
}

fn parse_header(header: &str, head: &mut HeadState) {
    if let Some(v) = header.strip_prefix("branch.oid ") {
        if v == "(initial)" {
            head.unborn = true;
        } else {
            head.oid = Some(v.to_string());
        }
    } else if let Some(v) = header.strip_prefix("branch.head ") {
        if v == "(detached)" {
            head.detached = true;
        } else {
            head.branch = Some(v.to_string());
        }
    } else if let Some(v) = header.strip_prefix("branch.upstream ") {
        head.upstream = Some(v.to_string());
    } else if let Some(v) = header.strip_prefix("branch.ab ") {
        for part in v.split(' ') {
            if let Some(n) = part.strip_prefix('+') {
                head.ahead = n.parse().unwrap_or(0);
            } else if let Some(n) = part.strip_prefix('-') {
                head.behind = n.parse().unwrap_or(0);
            }
        }
    }
}
