//! Tags a server made again on another commit. `git fetch --tags` keeps a tag you already have ("would clobber existing
//! tag") and fails that remote's fetch, though everything else came in. These find such tags in fetch's output, show
//! where each side points, and replace the chosen ones with the server's.

use super::runner::{git, Access, GitError, GitResult};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::path::Path;

/// A tag whose copy on `remote` points at another commit than yours.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MovedTag {
    pub remote: String,
    pub tag: String,
}

/// What fetch's output says: the moved tags, and whether anything else failed too (then fetch's error stands).
#[derive(Debug, Default, PartialEq)]
pub struct Parsed {
    pub moved: Vec<MovedTag>,
    pub has_other_errors: bool,
}

const CLOBBER: &str = "(would clobber existing tag)";

/// The tag of a line like ` ! [rejected]  v1.0 -> v1.0  (would clobber existing tag)`.
fn clobbered_tag(line: &str) -> Option<&str> {
    let line = line.trim();
    if !line.starts_with('!') || !line.ends_with(CLOBBER) {
        return None;
    }
    line.split("->").nth(1)?.split_whitespace().next()
}

fn take(pending: &mut Vec<String>, remote: &str) -> Vec<MovedTag> {
    pending.drain(..).map(|tag| MovedTag { remote: remote.to_string(), tag }).collect()
}

/// Reads `git fetch --all` stderr (C locale). A remote that failed ends its lines with "error: could not fetch <name>";
/// with a single remote there is no such line, so its tags go to `only_remote`.
pub fn parse(stderr: &str, only_remote: Option<&str>) -> Parsed {
    let (mut parsed, mut pending) = (Parsed::default(), Vec::new());
    for line in stderr.lines().map(str::trim) {
        if let Some(tag) = clobbered_tag(line) {
            pending.push(tag.to_string());
        } else if let Some(remote) = line.strip_prefix("error: could not fetch ") {
            parsed.has_other_errors |= pending.is_empty();
            parsed.moved.extend(take(&mut pending, remote));
        } else if line.starts_with('!') || line.starts_with("error:") || line.starts_with("fatal:") {
            parsed.has_other_errors = true;
        }
    }
    match only_remote {
        Some(remote) => parsed.moved.extend(take(&mut pending, remote)),
        None => parsed.has_other_errors |= !pending.is_empty(),
    }
    parsed
}

/// A commit a tag points at, with its subject when this repository has it.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TagSide {
    pub oid: String,
    pub subject: Option<String>,
}

/// Both sides of a moved tag, for the question before replacing yours.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TagMove {
    pub remote: String,
    pub tag: String,
    /// Yours. None if it is gone meanwhile.
    pub local: Option<TagSide>,
    /// The server's. None if the server couldn't be asked (offline) or no longer has it.
    pub server: Option<TagSide>,
    /// A branch or another tag still holds your commit. If not, replacing the tag lets go of it.
    pub is_kept: bool,
}

fn side(repo: &Path, oid: &str) -> TagSide {
    let subject = git(repo, &["log", "-1", "--format=%s", oid], Access::Read).ok().map(|o| o.text().trim().to_string());
    TagSide { oid: oid.to_string(), subject }
}

fn local_oid(repo: &Path, tag: &str) -> Option<String> {
    let out = git(repo, &["rev-parse", "--verify", "-q", &format!("refs/tags/{tag}^{{commit}}")], Access::Read).ok()?;
    Some(out.text().trim().to_string())
}

/// Whether any ref other than this tag reaches the commit.
fn is_kept(repo: &Path, tag: &str, oid: &str) -> bool {
    let Ok(out) = git(repo, &["for-each-ref", "--contains", oid, "--format=%(refname)"], Access::Read) else { return true };
    let own = format!("refs/tags/{tag}");
    out.text().lines().any(|r| !r.is_empty() && r != own)
}

/// The server's commit for each of these tags (an annotated tag's peeled line wins). Empty if the server can't be asked.
fn server_oids(repo: &Path, remote: &str, tags: &[&str]) -> HashMap<String, String> {
    let patterns: Vec<String> = tags.iter().flat_map(|t| [format!("refs/tags/{t}"), format!("refs/tags/{t}^{{}}")]).collect();
    let mut args = vec!["ls-remote", "--tags", remote];
    args.extend(patterns.iter().map(String::as_str));
    let Ok(out) = git(repo, &args, Access::Read) else { return HashMap::new() };
    let mut found = HashMap::new();
    for (oid, name) in out.text().lines().filter_map(|l| l.split_once('\t')) {
        let Some(name) = name.strip_prefix("refs/tags/") else { continue };
        match name.strip_suffix("^{}") {
            Some(tag) => { found.insert(tag.to_string(), oid.to_string()); }
            None => { found.entry(name.to_string()).or_insert_with(|| oid.to_string()); }
        }
    }
    found
}

fn by_remote(moved: &[MovedTag]) -> BTreeMap<&str, Vec<&str>> {
    let mut groups: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
    for m in moved {
        groups.entry(m.remote.as_str()).or_default().push(m.tag.as_str());
    }
    groups
}

/// Where yours and the server's copy of each tag point (asks each server once).
pub fn describe(repo: &Path, moved: &[MovedTag]) -> GitResult<Vec<TagMove>> {
    let servers: HashMap<&str, HashMap<String, String>> =
        by_remote(moved).into_iter().map(|(remote, tags)| (remote, server_oids(repo, remote, &tags))).collect();
    Ok(moved.iter().map(|m| {
        let local = local_oid(repo, &m.tag);
        let server = servers.get(m.remote.as_str()).and_then(|s| s.get(&m.tag)).map(|oid| side(repo, oid));
        let is_kept = local.as_deref().is_none_or(|oid| is_kept(repo, &m.tag, oid));
        TagMove { remote: m.remote.clone(), tag: m.tag.clone(), local: local.map(|oid| side(repo, &oid)), server, is_kept }
    }).collect())
}

fn check_tag(repo: &Path, tag: &str) -> GitResult<()> {
    let bad = || GitError::new(format!("Not a tag name: {tag}"));
    if tag.is_empty() || tag.starts_with('-') {
        return Err(bad());
    }
    git(repo, &["check-ref-format", &format!("refs/tags/{tag}")], Access::Read).map(|_| ()).map_err(|_| bad())
}

/// Replaces these tags with each server's copy (a forced fetch of just those tags, one call per remote).
pub fn replace(repo: &Path, moved: &[MovedTag]) -> GitResult<()> {
    for (remote, tags) in by_remote(moved) {
        super::remote::ensure_remote(repo, remote)?;
        tags.iter().try_for_each(|t| check_tag(repo, t))?;
        let specs: Vec<String> = tags.iter().map(|t| format!("+refs/tags/{t}:refs/tags/{t}")).collect();
        let mut args = vec!["fetch", "--no-tags", "--no-progress", remote];
        args.extend(specs.iter().map(String::as_str));
        git(repo, &args, Access::Write)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn moved(remote: &str, tag: &str) -> MovedTag {
        MovedTag { remote: remote.into(), tag: tag.into() }
    }

    #[test]
    fn a_single_remote_has_no_could_not_fetch_line() {
        let err = "From /tmp/a\n ! [rejected] v1.0+x     -> v1.0+x  (would clobber existing tag)\n ! [rejected] v2         -> v2  (would clobber existing tag)";
        let p = parse(err, Some("origin"));
        assert_eq!(p, Parsed { moved: vec![moved("origin", "v1.0+x"), moved("origin", "v2")], has_other_errors: false });
    }

    #[test]
    fn each_remote_gets_the_tags_above_its_could_not_fetch_line() {
        let err = "From /tmp/a\n ! [rejected] v1     -> v1  (would clobber existing tag)\nerror: could not fetch origin\nFrom ../b\n * [new branch]      x -> second/x\n ! [rejected] v2 -> v2  (would clobber existing tag)\nerror: could not fetch second";
        let p = parse(err, None);
        assert_eq!(p, Parsed { moved: vec![moved("origin", "v1"), moved("second", "v2")], has_other_errors: false });
    }

    #[test]
    fn another_failure_keeps_the_fetch_an_error() {
        let err = " ! [rejected] v1 -> v1  (would clobber existing tag)\nerror: could not fetch origin\nfatal: '../missing.git' does not appear to be a git repository\nerror: could not fetch gone";
        assert!(parse(err, None).has_other_errors);
        assert!(parse(" ! [rejected]  main -> main  (non-fast-forward)", Some("origin")).has_other_errors);
        assert!(parse(" ! [rejected] v1 -> v1  (would clobber existing tag)", None).has_other_errors, "whose tag is unknown");
    }
}
