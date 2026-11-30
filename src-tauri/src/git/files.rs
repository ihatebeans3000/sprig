//! File list for the file browser and file contents at a commit.
//! List: for the working tree, tracked files (+ new non-ignored files); at a commit, its tree. Submodules and symlinks are told apart.

use super::runner::{git, run, Access};
use super::{GitError, GitResult};
use serde::Serialize;
use std::collections::BTreeMap;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RepoFile {
    pub path: String,
    /// file, link, submodule.
    pub kind: String,
    /// New file not yet tracked.
    pub is_untracked: bool,
}

fn kind_of_mode(mode: &str) -> &'static str {
    match mode {
        "120000" => "link",
        "160000" => "submodule",
        _ => "file",
    }
}

/// "mode ... \tpath" line of `ls-files -s -z` or `ls-tree -r -z`.
fn parse_staged(text: &str, mode_at: usize) -> Vec<(String, String)> {
    text.split('\0')
        .filter_map(|entry| {
            let (meta, path) = entry.split_once('\t')?;
            let mode = meta.split(' ').nth(mode_at)?;
            Some((path.to_string(), kind_of_mode(mode).to_string()))
        })
        .collect()
}

fn check_rev(rev: &str) -> GitResult<()> {
    if rev.is_empty() || rev.starts_with('-') || rev.contains(char::is_whitespace) {
        return Err(GitError::new("That revision name isn't valid."));
    }
    Ok(())
}

/// Without rev, the working tree; with rev, that commit's files. Sorted by path.
pub fn list(repo: &Path, rev: Option<&str>, limit: usize) -> GitResult<Vec<RepoFile>> {
    let mut files = BTreeMap::new();
    if let Some(rev) = rev {
        check_rev(rev)?;
        let out = git(repo, &["ls-tree", "-r", "-z", "--end-of-options", rev], Access::Read)?;
        for (path, kind) in parse_staged(&out.text(), 0) {
            files.insert(path.clone(), RepoFile { path, kind, is_untracked: false });
        }
    } else {
        let staged = git(repo, &["ls-files", "-s", "-z"], Access::Read)?;
        for (path, kind) in parse_staged(&staged.text(), 0) {
            files.insert(path.clone(), RepoFile { path, kind, is_untracked: false });
        }
        let others = git(repo, &["ls-files", "-z", "--others", "--exclude-standard"], Access::Read)?;
        for path in others.text().split('\0').filter(|p| !p.is_empty()) {
            files.entry(path.to_string()).or_insert(RepoFile { path: path.to_string(), kind: "file".into(), is_untracked: true });
        }
    }
    Ok(files.into_values().take(limit).collect())
}

/// Bytes of a file at a commit. If too large, only the size (content left empty).
pub fn blob(repo: &Path, rev: &str, path: &str) -> GitResult<(u64, Option<Vec<u8>>)> {
    check_rev(rev)?;
    let spec = format!("{rev}:{path}");
    let size_text = git(repo, &["cat-file", "-s", &spec], Access::Read)?.text();
    let size: u64 = size_text.trim().parse().map_err(|_| GitError::new("Could not read that file at this commit."))?;
    if size > crate::workfile::MAX_BYTES {
        return Ok((size, None));
    }
    let out = run(repo, &["cat-file", "blob", &spec], Access::Read, None, &[0])?;
    Ok((size, Some(out.stdout)))
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GrepHit {
    pub path: String,
    /// 1-based.
    pub line: u32,
    /// The line (only its start if too long).
    pub text: String,
}

/// Each line is passed on up to this length.
const MAX_LINE_CHARS: usize = 240;

/// "path\0line\0text" lines of `git grep -z -n`. With rev, strips the "rev:" before path.
pub fn parse_grep(text: &str, rev: Option<&str>, limit: usize) -> Vec<GrepHit> {
    let prefix = rev.map(|r| format!("{r}:"));
    text.lines()
        .filter_map(|record| {
            let mut parts = record.splitn(3, '\0');
            let raw_path = parts.next()?;
            let line = parts.next()?.parse().ok()?;
            let body = parts.next().unwrap_or("");
            let path = prefix.as_deref().and_then(|p| raw_path.strip_prefix(p)).unwrap_or(raw_path).to_string();
            Some(GrepHit { path, line, text: body.chars().take(MAX_LINE_CHARS).collect() })
        })
        .take(limit)
        .collect()
}

/// Search options. With path, only within that file (or folder).
#[derive(Debug, Clone, Default)]
pub struct GrepOptions {
    pub case_sensitive: bool,
    pub whole_word: bool,
    /// Extended regex (-E). Otherwise literal (-F).
    pub regex: bool,
    pub path: Option<String>,
}

/// Searches file contents (default: literal, case-insensitive). Skips binaries. In the working tree, also new non-ignored files.
/// Up to 20 lines per file across the project, 1000 lines within one file.
pub fn grep(repo: &Path, query: &str, rev: Option<&str>, opts: &GrepOptions, limit: usize) -> GitResult<Vec<GrepHit>> {
    let q = query.trim();
    if q.chars().count() < 2 {
        return Ok(Vec::new());
    }
    let per_file = if opts.path.is_some() { "--max-count=1000" } else { "--max-count=20" };
    let mut args = vec!["grep", "-n", "-z", "-I", per_file, "--no-color", if opts.regex { "-E" } else { "-F" }];
    if !opts.case_sensitive {
        args.push("-i");
    }
    if opts.whole_word {
        args.push("-w");
    }
    if rev.is_none() {
        args.push("--untracked");
    }
    args.extend(["-e", q]);
    if let Some(rev) = rev {
        check_rev(rev)?;
        args.push(rev);
    }
    args.push("--");
    if let Some(path) = opts.path.as_deref() {
        args.push(path);
    }
    let out = run(repo, &args, Access::Read, None, &[0, 1])?;
    Ok(parse_grep(&out.text(), rev, limit))
}

#[cfg(test)]
mod grep_tests {
    use super::*;

    #[test]
    fn reads_grep_records() {
        let text = "lib/a.dart\x0012\x00  final queue = Queue();\nREADME.md\x003\x00Queue notes\n";
        let hits = parse_grep(text, None, 10);
        assert_eq!(hits[0], GrepHit { path: "lib/a.dart".into(), line: 12, text: "  final queue = Queue();".into() });
        let at = parse_grep("abc123:lib/a.dart\x001\x00x\n", Some("abc123"), 10);
        assert_eq!(at[0].path, "lib/a.dart");
        assert_eq!(parse_grep(text, None, 1).len(), 1);
    }
}
