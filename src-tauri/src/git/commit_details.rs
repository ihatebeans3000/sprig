//! Commit details: committer, full message, per-file added/deleted line counts. Merge commits are compared with the first parent (same as the file list).

use super::runner::{git, Access, GitError, GitResult};
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FileStat {
    pub path: String,
    /// None for binary files.
    pub additions: Option<u32>,
    pub deletions: Option<u32>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CommitDetails {
    pub committer_name: String,
    pub committer_email: String,
    pub committer_time: i64,
    pub message: String,
    pub stats: Vec<FileStat>,
}

fn check_oid(oid: &str) -> GitResult<()> {
    let ok = (4..=64).contains(&oid.len()) && oid.chars().all(|c| c.is_ascii_hexdigit());
    if ok { Ok(()) } else { Err(GitError::new(format!("Not a commit id: {oid}"))) }
}

/// `--numstat -z`: `3\t1\tpath\0`, or for renames `3\t1\t\0old\0new\0`; binaries give `-\t-\t...`.
pub fn parse_numstat(text: &str) -> Vec<FileStat> {
    let mut tokens = text.split('\0');
    let mut stats = Vec::new();
    while let Some(token) = tokens.next() {
        let mut parts = token.trim_start_matches('\n').splitn(3, '\t');
        let (Some(add), Some(del), Some(path)) = (parts.next(), parts.next(), parts.next()) else { continue };
        let path = if path.is_empty() { tokens.nth(1).unwrap_or_default().to_string() } else { path.to_string() };
        stats.push(FileStat { path, additions: add.parse().ok(), deletions: del.parse().ok() });
    }
    stats
}

pub fn read(repo: &Path, oid: &str) -> GitResult<CommitDetails> {
    check_oid(oid)?;
    let head = git(repo, &["show", "-s", "--format=%cn%x00%ce%x00%ct%x00%B", oid], Access::Read)?.text();
    let mut parts = head.splitn(4, '\0');
    let (name, email, time, message) = (parts.next(), parts.next(), parts.next(), parts.next());
    let numstat = git(repo, &["show", "--format=", "--numstat", "-z", "-M", "--diff-merges=first-parent", oid], Access::Read)?.text();
    Ok(CommitDetails {
        committer_name: name.unwrap_or_default().to_string(),
        committer_email: email.unwrap_or_default().to_string(),
        committer_time: time.unwrap_or("0").trim().parse().unwrap_or(0),
        message: message.unwrap_or_default().trim_end().to_string(),
        stats: parse_numstat(&numstat),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Real repository check (run by hand only): SPRIG_LIVE_REPO=~/repo cargo test live_details -- --ignored --nocapture
    #[test]
    #[ignore]
    fn live_details() {
        let repo = std::path::PathBuf::from(std::env::var("SPRIG_LIVE_REPO").expect("SPRIG_LIVE_REPO"));
        for oid in git(&repo, &["log", "-40", "--format=%H"], Access::Read).unwrap().text().lines() {
            let d = read(&repo, oid).unwrap();
            let sum: u32 = d.stats.iter().filter_map(|s| s.additions).sum();
            assert!(!d.stats.is_empty() || d.message.starts_with("Merge"), "{oid} has no stats");
            println!("LIVE {} files={} +{} body_lines={} committer_differs={}", &oid[..8], d.stats.len(), sum, d.message.lines().count(), d.committer_name.is_empty());
        }
    }

    #[test]
    fn reads_numstat_with_renames_and_binaries() {
        let text = "3\t1\tsrc/a.rs\0-\t-\tlogo.png\00\t0\t\0old/name.txt\0new/name.txt\0";
        let stats = parse_numstat(text);
        assert_eq!(stats.len(), 3);
        assert_eq!(stats[0], FileStat { path: "src/a.rs".into(), additions: Some(3), deletions: Some(1) });
        assert_eq!(stats[1].additions, None);
        assert_eq!(stats[2].path, "new/name.txt");
    }
}
