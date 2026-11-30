//! Line-level stage / unstage / discard against real git in temporary repositories. Asserts exact index and
//! working-tree bytes. Picks are built from the parsed diff, the same way the frontend builds them.

use super::diff::{self, DiffOptions, DiffSource, LineKind};
use super::lines::{apply_lines, LinePick};
use super::runner::{git, Access};
use super::worktree::HunkAction;
use std::fs;
use std::path::Path;
use std::sync::Once;
use tempfile::TempDir;

static ENV: Once = Once::new();

fn repo_with(base: &[u8]) -> TempDir {
    ENV.call_once(|| unsafe {
        std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
        std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
    });
    let tmp = TempDir::new().unwrap();
    let d = tmp.path();
    for args in [&["init", "-q", "-b", "main"][..], &["config", "user.name", "T"], &["config", "user.email", "t@example.com"], &["config", "core.autocrlf", "false"]] {
        git(d, args, Access::Write).unwrap();
    }
    fs::write(d.join("f.txt"), base).unwrap();
    git(d, &["add", "-A"], Access::Write).unwrap();
    git(d, &["commit", "-q", "-m", "base"], Access::Write).unwrap();
    tmp
}

fn index_of(d: &Path) -> Vec<u8> {
    git(d, &["show", ":f.txt"], Access::Read).unwrap().stdout
}

/// Picks the added/deleted lines whose text is in `texts`, from the diff the user would see.
fn picks(d: &Path, source: DiffSource, context: u32, texts: &[(&str, &str)]) -> Vec<LinePick> {
    let shown = diff::read_with(d, "f.txt", None, source, DiffOptions { context, ignore_whitespace: false }).unwrap();
    let mut out = Vec::new();
    for (h, hunk) in shown.hunks.iter().enumerate() {
        for (i, l) in hunk.lines.iter().enumerate() {
            let kind = match l.kind { LineKind::Add => "add", LineKind::Del => "del", LineKind::Context => continue };
            if texts.contains(&(kind, l.text.as_str())) {
                out.push(LinePick { hunk: h, line: i, kind: kind.into(), text: l.text.clone(), header: hunk.header.clone() });
            }
        }
    }
    assert_eq!(out.len(), texts.len(), "every wanted line should be in the diff");
    out
}

#[test]
fn stages_one_added_line_next_to_a_replaced_line() {
    let tmp = repo_with(b"a\nb\nc\n");
    let d = tmp.path();
    fs::write(d.join("f.txt"), "a\nB\nc\nd\n").unwrap();
    apply_lines(d, "f.txt", &picks(d, DiffSource::Unstaged, 3, &[("add", "d")]), HunkAction::Stage, 3).unwrap();
    assert_eq!(index_of(d), b"a\nb\nc\nd\n");
    assert_eq!(fs::read(d.join("f.txt")).unwrap(), b"a\nB\nc\nd\n", "working tree untouched");
}

#[test]
fn stages_a_replaced_pair_only() {
    let tmp = repo_with(b"a\nb\nc\n");
    let d = tmp.path();
    fs::write(d.join("f.txt"), "a\nB\nc\nd\n").unwrap();
    apply_lines(d, "f.txt", &picks(d, DiffSource::Unstaged, 3, &[("del", "b"), ("add", "B")]), HunkAction::Stage, 3).unwrap();
    assert_eq!(index_of(d), b"a\nB\nc\n");
}

#[test]
fn unstages_one_line() {
    let tmp = repo_with(b"a\nb\nc\n");
    let d = tmp.path();
    fs::write(d.join("f.txt"), "a\nB\nc\nd\n").unwrap();
    git(d, &["add", "f.txt"], Access::Write).unwrap();
    apply_lines(d, "f.txt", &picks(d, DiffSource::Staged, 3, &[("add", "d")]), HunkAction::Unstage, 3).unwrap();
    assert_eq!(index_of(d), b"a\nB\nc\n");
    assert_eq!(fs::read(d.join("f.txt")).unwrap(), b"a\nB\nc\nd\n");
}

#[test]
fn discards_one_line_and_one_pair() {
    let tmp = repo_with(b"a\nb\nc\n");
    let d = tmp.path();
    fs::write(d.join("f.txt"), "a\nB\nc\nd\n").unwrap();
    apply_lines(d, "f.txt", &picks(d, DiffSource::Unstaged, 3, &[("add", "d")]), HunkAction::Discard, 3).unwrap();
    assert_eq!(fs::read(d.join("f.txt")).unwrap(), b"a\nB\nc\n");
    apply_lines(d, "f.txt", &picks(d, DiffSource::Unstaged, 3, &[("del", "b"), ("add", "B")]), HunkAction::Discard, 3).unwrap();
    assert_eq!(fs::read(d.join("f.txt")).unwrap(), b"a\nb\nc\n");
    assert_eq!(index_of(d), b"a\nb\nc\n", "index untouched");
}

#[test]
fn applies_two_hunks_below_an_unpicked_one() {
    let base: String = (1..=30).map(|n| format!("{n}\n")).collect();
    let tmp = repo_with(base.as_bytes());
    let d = tmp.path();
    let changed = base.replace("2\n", "two\n").replace("\n15\n", "\nfifteen\n").replace("\n28\n", "\n28\nnew\n");
    fs::write(d.join("f.txt"), &changed).unwrap();
    let p = picks(d, DiffSource::Unstaged, 3, &[("del", "15"), ("add", "fifteen"), ("add", "new")]);
    apply_lines(d, "f.txt", &p, HunkAction::Stage, 3).unwrap();
    let want = base.replace("\n15\n", "\nfifteen\n").replace("\n28\n", "\n28\nnew\n");
    assert_eq!(String::from_utf8(index_of(d)).unwrap(), want);
}

#[test]
fn keeps_crlf_line_endings() {
    let tmp = repo_with(b"a\r\nb\r\nc\r\n");
    let d = tmp.path();
    fs::write(d.join("f.txt"), b"a\r\nB\r\nc\r\nd\r\n").unwrap();
    apply_lines(d, "f.txt", &picks(d, DiffSource::Unstaged, 3, &[("add", "d")]), HunkAction::Stage, 3).unwrap();
    assert_eq!(index_of(d), b"a\r\nb\r\nc\r\nd\r\n");
}

#[test]
fn keeps_a_missing_newline_at_the_end() {
    let tmp = repo_with(b"a\nb\nc");
    let d = tmp.path();
    fs::write(d.join("f.txt"), "a\nB\nc").unwrap();
    apply_lines(d, "f.txt", &picks(d, DiffSource::Unstaged, 3, &[("del", "b"), ("add", "B")]), HunkAction::Stage, 3).unwrap();
    assert_eq!(index_of(d), b"a\nB\nc");
}

#[test]
fn works_with_zero_context() {
    let base: String = (1..=9).map(|n| format!("{n}\n")).collect();
    let tmp = repo_with(base.as_bytes());
    let d = tmp.path();
    fs::write(d.join("f.txt"), base.replace("5\n", "five\n").replace("8\n", "eight\n")).unwrap();
    apply_lines(d, "f.txt", &picks(d, DiffSource::Unstaged, 0, &[("del", "8"), ("add", "eight")]), HunkAction::Stage, 0).unwrap();
    assert_eq!(String::from_utf8(index_of(d)).unwrap(), base.replace("8\n", "eight\n"));
}

#[test]
fn refuses_a_diff_that_changed_since_it_was_shown() {
    let tmp = repo_with(b"a\nb\nc\n");
    let d = tmp.path();
    fs::write(d.join("f.txt"), "a\nB\nc\nd\n").unwrap();
    let mut p = picks(d, DiffSource::Unstaged, 3, &[("add", "d")]);
    p[0].text = "something else".into();
    let err = apply_lines(d, "f.txt", &p, HunkAction::Discard, 3).unwrap_err();
    assert!(err.message.contains("changed"), "{}", err.message);
    assert_eq!(fs::read(d.join("f.txt")).unwrap(), b"a\nB\nc\nd\n", "nothing applied");
}

#[test]
fn refuses_partial_lines_of_a_new_file() {
    let tmp = repo_with(b"a\n");
    let d = tmp.path();
    fs::write(d.join("g.txt"), "x\ny\n").unwrap();
    git(d, &["add", "g.txt"], Access::Write).unwrap();
    let shown = diff::read_with(d, "g.txt", None, DiffSource::Staged, DiffOptions { context: 3, ignore_whitespace: false }).unwrap();
    let h = &shown.hunks[0];
    let p = vec![LinePick { hunk: 0, line: 0, kind: "add".into(), text: h.lines[0].text.clone(), header: h.header.clone() }];
    assert!(apply_lines(d, "g.txt", &p, HunkAction::Unstage, 3).is_err());
}

#[test]
fn discards_and_unstages_across_hunks_in_reverse() {
    let base: String = (1..=30).map(|n| format!("{n}\n")).collect();
    let changed = base.replace("2\n", "two\n").replace("\n15\n", "\nfifteen\n").replace("\n28\n", "\n28\nnew\n");
    let tmp = repo_with(base.as_bytes());
    let d = tmp.path();
    fs::write(d.join("f.txt"), &changed).unwrap();
    git(d, &["add", "f.txt"], Access::Write).unwrap();
    let p = picks(d, DiffSource::Staged, 3, &[("del", "15"), ("add", "fifteen"), ("add", "new")]);
    apply_lines(d, "f.txt", &p, HunkAction::Unstage, 3).unwrap();
    assert_eq!(String::from_utf8(index_of(d)).unwrap(), base.replace("2\n", "two\n"), "only the first change stays staged");
    let p = picks(d, DiffSource::Unstaged, 3, &[("del", "15"), ("add", "fifteen"), ("add", "new")]);
    apply_lines(d, "f.txt", &p, HunkAction::Discard, 3).unwrap();
    assert_eq!(String::from_utf8(fs::read(d.join("f.txt")).unwrap()).unwrap(), base.replace("2\n", "two\n"));
}
