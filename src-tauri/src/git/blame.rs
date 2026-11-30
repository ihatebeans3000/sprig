//! Reads `git blame --porcelain` into line groups (consecutive lines from the same commit). Uncommitted lines have an all-zero oid.

use super::runner::{git, Access};
use super::{GitError, GitResult};
use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BlameGroup {
    pub oid: String,
    pub author: String,
    pub author_email: String,
    pub author_time: i64,
    pub summary: String,
    /// 1-based line number (in the current file) and line count.
    pub start: u32,
    pub count: u32,
    pub is_uncommitted: bool,
}

#[derive(Default, Clone)]
struct CommitInfo {
    author: String,
    email: String,
    time: i64,
    summary: String,
}

fn is_header(line: &str) -> bool {
    line.len() > 41 && line.as_bytes()[40] == b' ' && line[..40].bytes().all(|b| b.is_ascii_hexdigit())
}

fn apply_key(info: &mut CommitInfo, line: &str) {
    let (key, value) = line.split_once(' ').unwrap_or((line, ""));
    match key {
        "author" => info.author = value.to_string(),
        "author-mail" => info.email = value.trim_start_matches('<').trim_end_matches('>').to_string(),
        "author-time" => info.time = value.parse().unwrap_or(0),
        "summary" => info.summary = value.to_string(),
        _ => {}
    }
}

pub fn parse_porcelain(text: &str) -> Vec<BlameGroup> {
    let (mut infos, mut groups, mut current) = (HashMap::<String, CommitInfo>::new(), Vec::<(String, u32, u32)>::new(), String::new());
    for line in text.lines() {
        if is_header(line) {
            let parts: Vec<&str> = line.split(' ').collect();
            current = parts[0].to_string();
            if let (Some(start), Some(count)) = (parts.get(2).and_then(|s| s.parse().ok()), parts.get(3).and_then(|s| s.parse().ok())) {
                groups.push((current.clone(), start, count));
            }
        } else if !line.starts_with('\t') {
            apply_key(infos.entry(current.clone()).or_default(), line);
        }
    }
    groups
        .into_iter()
        .map(|(oid, start, count)| {
            let info = infos.get(&oid).cloned().unwrap_or_default();
            let is_uncommitted = oid.bytes().all(|b| b == b'0');
            BlameGroup { oid, author: info.author, author_email: info.email, author_time: info.time, summary: info.summary, start, count, is_uncommitted }
        })
        .collect()
}

/// Without rev, the working tree file (uncommitted lines included).
pub fn blame(repo: &Path, path: &str, rev: Option<&str>) -> GitResult<Vec<BlameGroup>> {
    let mut args = vec!["blame", "--porcelain"];
    if let Some(rev) = rev {
        if rev.starts_with('-') || rev.is_empty() {
            return Err(GitError::new("That revision name isn't valid."));
        }
        args.push(rev);
    }
    args.extend(["--", path]);
    Ok(parse_porcelain(&git(repo, &args, Access::Read)?.text()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn groups_lines_by_commit() {
        let a = "a".repeat(40);
        let b = "b".repeat(40);
        let text = format!(
            "{a} 1 1 2\nauthor Tëster\nauthor-mail <gildong@example.com>\nauthor-time 1700000000\nsummary first\nfilename f.txt\n\tline one\n{a} 2 2\n\tline two\n{b} 3 3 1\nauthor Jin\nauthor-mail <minji@example.com>\nauthor-time 1700000100\nsummary second\nfilename f.txt\n\tline three\n"
        );
        let groups = parse_porcelain(&text);
        assert_eq!(groups.len(), 2);
        assert_eq!((groups[0].author.as_str(), groups[0].start, groups[0].count), ("Tëster", 1, 2));
        assert_eq!((groups[1].summary.as_str(), groups[1].author_email.as_str(), groups[1].start), ("second", "minji@example.com", 3));
        let zero = format!("{} 1 1 1\nauthor Not Committed Yet\nsummary Version of f.txt from f.txt\n\tx\n", "0".repeat(40));
        assert!(parse_porcelain(&zero)[0].is_uncommitted);
    }
}
