//! Commit history. Read page by page.

use super::runner::{git, Access, GitResult};
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum RefKind {
    /// Current branch that HEAD points to.
    Head,
    /// HEAD checked out on a commit rather than a branch (detached). Name is "HEAD".
    Detached,
    Branch,
    Remote,
    Tag,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CommitRef {
    pub name: String,
    pub kind: RefKind,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Commit {
    pub oid: String,
    pub parents: Vec<String>,
    pub refs: Vec<CommitRef>,
    pub author_name: String,
    pub author_email: String,
    /// Unix seconds.
    pub author_time: i64,
    pub subject: String,
}

const RECORD_SEP: char = '\u{1e}';

/// With rev, only that branch/ref's history; with all, every branch; otherwise HEAD.
const FORMAT: &str = "--format=%H%x00%P%x00%D%x00%aN%x00%aE%x00%at%x00%s%x1e";

#[cfg_attr(not(test), allow(dead_code))]
pub fn read(repo: &Path, skip: u32, limit: u32, all: bool, rev: Option<&str>) -> GitResult<Vec<Commit>> {
    read_path(repo, skip, limit, all, rev, None)
}

/// With path, only that file's history (following it across renames).
pub fn read_path(
    repo: &Path,
    skip: u32,
    limit: u32,
    all: bool,
    rev: Option<&str>,
    path: Option<&str>,
) -> GitResult<Vec<Commit>> {
    read_hiding(repo, skip, limit, all, rev, path, &[], false)
}

/// When showing all branches, leaves out hidden refs (patterns like refs/heads/x, refs/remotes/origin/feature/*) (--exclude).
pub fn read_hiding(
    repo: &Path,
    skip: u32,
    limit: u32,
    all: bool,
    rev: Option<&str>,
    path: Option<&str>,
    hidden: &[String],
    topo: bool,
) -> GitResult<Vec<Commit>> {
    let excludes: Vec<String> = hidden
        .iter()
        .filter(|h| h.starts_with("refs/") && !h.contains(char::is_whitespace))
        .map(|h| format!("--exclude={h}"))
        .collect();
    let skip_arg = format!("--skip={skip}");
    let limit_arg = format!("--max-count={limit}");
    // --date-order: commit time, branches interleave. --topo-order: each branch's commits together (fewer crossing lines).
    let order = if topo { "--topo-order" } else { "--date-order" };
    let mut args = vec!["log", "--no-show-signature", "--decorate=full", order, FORMAT, &skip_arg, &limit_arg];
    if let Some(r) = rev.filter(|r| !r.trim().is_empty()) {
        // Keep ref names from being parsed as options.
        args.extend(["--end-of-options", r]);
    } else if all {
        args.extend(excludes.iter().map(String::as_str));
        // Stashes are added by the page as lines off the commit they were made on (git's view of one is 2-3 commits).
        args.extend(["--exclude=refs/stash", "--all"]);
    } else {
        // A repository with no commits has empty history.
        if git(repo, &["rev-parse", "--verify", "--quiet", "HEAD"], Access::Read).is_err() {
            return Ok(Vec::new());
        }
        args.push("HEAD");
    }
    if let Some(p) = path.filter(|p| !p.is_empty()) {
        args.insert(1, "--follow");
        args.extend(["--", p]);
    } else {
        args.push("--");
    }
    let out = git(repo, &args, Access::Read)?;
    Ok(parse(&out.text()))
}

/// Commits for the given revisions (for hash search).
pub fn read_revs(repo: &Path, revs: &[&str], limit: u32) -> GitResult<Vec<Commit>> {
    let limit_arg = format!("--max-count={limit}");
    let mut args = vec!["log", "--no-show-signature", "--decorate=full", FORMAT, &limit_arg, "--end-of-options"];
    args.extend_from_slice(revs);
    args.push("--");
    Ok(parse(&git(repo, &args, Access::Read)?.text()))
}

/// Search with filters such as --grep and --author.
pub fn read_filtered(repo: &Path, filters: &[&str], limit: u32) -> GitResult<Vec<Commit>> {
    let limit_arg = format!("--max-count={limit}");
    let mut args = vec!["log", "--no-show-signature", "--decorate=full", "--date-order", FORMAT, &limit_arg];
    args.extend_from_slice(filters);
    args.push("--");
    Ok(parse(&git(repo, &args, Access::Read)?.text()))
}

pub fn parse(text: &str) -> Vec<Commit> {
    text.split(RECORD_SEP)
        .filter_map(|rec| {
            let rec = rec.trim_start_matches('\n');
            if rec.is_empty() {
                return None;
            }
            let f: Vec<&str> = rec.splitn(7, '\0').collect();
            if f.len() < 7 {
                return None;
            }
            Some(Commit {
                oid: f[0].to_string(),
                parents: f[1].split(' ').filter(|p| !p.is_empty()).map(str::to_string).collect(),
                refs: parse_refs(f[2]),
                author_name: f[3].to_string(),
                author_email: f[4].to_string(),
                author_time: f[5].parse().unwrap_or(0),
                subject: f[6].to_string(),
            })
        })
        .collect()
}

/// Splits `HEAD -> refs/heads/main, refs/remotes/origin/main, tag: refs/tags/v1`.
fn parse_refs(decor: &str) -> Vec<CommitRef> {
    let mut refs = Vec::new();
    for part in decor.split(", ").filter(|p| !p.is_empty()) {
        if let Some(r) = part.strip_prefix("HEAD -> ") {
            refs.push(CommitRef { name: short(r), kind: RefKind::Head });
        } else if let Some(r) = part.strip_prefix("tag: ") {
            refs.push(CommitRef { name: short(r), kind: RefKind::Tag });
        } else if part == "HEAD" {
            refs.push(CommitRef { name: "HEAD".into(), kind: RefKind::Detached });
        } else if part.starts_with("refs/remotes/") {
            if !part.ends_with("/HEAD") {
                refs.push(CommitRef { name: short(part), kind: RefKind::Remote });
            }
        } else if part.starts_with("refs/heads/") {
            refs.push(CommitRef { name: short(part), kind: RefKind::Branch });
        }
    }
    refs
}

fn short(full: &str) -> String {
    full.strip_prefix("refs/heads/")
        .or_else(|| full.strip_prefix("refs/remotes/"))
        .or_else(|| full.strip_prefix("refs/tags/"))
        .unwrap_or(full)
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detached_head_is_its_own_ref() {
        let refs = parse_refs("HEAD, refs/heads/main, tag: refs/tags/v1");
        assert_eq!(refs[0], CommitRef { name: "HEAD".into(), kind: RefKind::Detached });
        assert_eq!(refs[1], CommitRef { name: "main".into(), kind: RefKind::Branch });
        assert_eq!(refs[2], CommitRef { name: "v1".into(), kind: RefKind::Tag });
    }

    #[test]
    fn attached_head_marks_the_branch() {
        let refs = parse_refs("HEAD -> refs/heads/main, refs/remotes/origin/main, refs/remotes/origin/HEAD");
        assert_eq!(refs, vec![
            CommitRef { name: "main".into(), kind: RefKind::Head },
            CommitRef { name: "origin/main".into(), kind: RefKind::Remote },
        ]);
    }
}
