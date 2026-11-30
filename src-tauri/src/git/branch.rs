//! Local and remote branch list.

use super::runner::{git, Access, GitResult};
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Branch {
    /// Short name (main, origin/main).
    pub name: String,
    pub remote: bool,
    pub current: bool,
    pub oid: String,
    pub upstream: Option<String>,
    /// In the form "ahead 1, behind 2". None if absent.
    pub track: Option<String>,
    /// Last commit time (Unix seconds).
    pub committed_at: i64,
}

pub fn read(repo: &Path) -> GitResult<Vec<Branch>> {
    let out = git(
        repo,
        &[
            "for-each-ref",
            "--sort=-committerdate",
            "--format=%(refname)%00%(objectname)%00%(HEAD)%00%(upstream:short)%00%(upstream:track,nobracket)%00%(committerdate:unix)",
            "refs/heads",
            "refs/remotes",
        ],
        Access::Read,
    )?;
    Ok(parse(&out.text()))
}

pub fn parse(text: &str) -> Vec<Branch> {
    text.lines()
        .filter_map(|line| {
            let f: Vec<&str> = line.split('\0').collect();
            if f.len() < 6 {
                return None;
            }
            let full = f[0];
            // Skip symbolic refs like origin/HEAD.
            if full.starts_with("refs/remotes/") && full.ends_with("/HEAD") {
                return None;
            }
            let (name, remote) = if let Some(n) = full.strip_prefix("refs/heads/") {
                (n.to_string(), false)
            } else if let Some(n) = full.strip_prefix("refs/remotes/") {
                (n.to_string(), true)
            } else {
                return None;
            };
            Some(Branch {
                name,
                remote,
                current: f[2] == "*",
                oid: f[1].to_string(),
                upstream: non_empty(f[3]),
                track: non_empty(f[4]),
                committed_at: f[5].trim().parse().unwrap_or(0),
            })
        })
        .collect()
}

fn non_empty(s: &str) -> Option<String> {
    let s = s.trim();
    if s.is_empty() { None } else { Some(s.to_string()) }
}
