//! Conflict markers in a working file: reading them into plain parts and conflicts, and writing the file back with each
//! conflict replaced by the chosen side(s) or the user's own text. Byte-exact: line endings (CRLF), a missing final
//! newline and non-UTF-8 bytes in the unchanged parts and in the chosen sides are kept as they are.

use super::runner::{git, Access, GitError, GitResult};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, PartialEq)]
enum Part {
    Text(Vec<u8>),
    Conflict { ours: Vec<u8>, base: Option<Vec<u8>>, theirs: Vec<u8>, ours_label: String, theirs_label: String },
}

/// What the screen shows: plain text and conflicts, in file order.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum ShownPart {
    Text { text: String },
    // rename_all on the enum only renames the tags; the fields need their own (oursLabel, theirsLabel).
    #[serde(rename_all = "camelCase")]
    Conflict { ours: String, base: Option<String>, theirs: String, ours_label: String, theirs_label: String },
}

#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", tag = "use")]
pub enum Resolution {
    Ours,
    Theirs,
    OursThenTheirs,
    TheirsThenOurs,
    /// The user's own text for this conflict (newlines become the file's line ending).
    Custom { text: String },
}

fn label(line: &[u8], marker: &[u8]) -> String {
    String::from_utf8_lossy(&line[marker.len()..]).trim().to_string()
}

fn is_marker(line: &[u8], marker: &[u8]) -> bool {
    line.starts_with(marker) && matches!(line.get(marker.len()), None | Some(b' ' | b'\r' | b'\n'))
}

/// Splits the file into parts. None when there are no markers or they don't pair up (the screen then offers the editor).
fn parse(bytes: &[u8]) -> Option<Vec<Part>> {
    let (mut parts, mut text, mut found) = (Vec::new(), Vec::new(), false);
    let mut lines = bytes.split_inclusive(|b| *b == b'\n').peekable();
    while let Some(line) = lines.next() {
        if !is_marker(line, b"<<<<<<<") {
            text.extend_from_slice(line);
            continue;
        }
        let ours_label = label(line, b"<<<<<<<");
        let (mut ours, mut base, mut theirs, mut stage) = (Vec::new(), None::<Vec<u8>>, Vec::new(), 0);
        let theirs_label = loop {
            let l = lines.next()?;
            if stage == 0 && is_marker(l, b"|||||||") { base = Some(Vec::new()); stage = 1; continue; }
            if stage < 2 && is_marker(l, b"=======") { stage = 2; continue; }
            if stage == 2 && is_marker(l, b">>>>>>>") { break label(l, b">>>>>>>"); }
            if is_marker(l, b"<<<<<<<") { return None; }
            match stage { 0 => ours.extend_from_slice(l), 1 => base.as_mut()?.extend_from_slice(l), _ => theirs.extend_from_slice(l) }
        };
        parts.push(Part::Text(std::mem::take(&mut text)));
        parts.push(Part::Conflict { ours, base, theirs, ours_label, theirs_label });
        found = true;
    }
    parts.push(Part::Text(text));
    found.then_some(parts)
}

/// The file's line ending, from its first line (LF when it has none).
fn eol_of(bytes: &[u8]) -> &'static [u8] {
    match bytes.iter().position(|b| *b == b'\n') {
        Some(i) if i > 0 && bytes[i - 1] == b'\r' => b"\r\n",
        _ => b"\n",
    }
}

/// The user's text with the file's line endings, ending in one (a conflict always covers whole lines).
fn custom_bytes(text: &str, eol: &[u8]) -> Vec<u8> {
    let body = text.replace("\r\n", "\n");
    let body = body.strip_suffix('\n').unwrap_or(&body);
    if body.is_empty() {
        return Vec::new();
    }
    let mut out = body.split('\n').map(str::as_bytes).collect::<Vec<_>>().join(eol);
    out.extend_from_slice(eol);
    out
}

/// The file with every conflict resolved. Errors if a resolution is missing or the result still has markers.
fn merge(parts: &[Part], resolutions: &[Resolution], eol: &[u8]) -> GitResult<Vec<u8>> {
    let mut out = Vec::new();
    let mut choices = resolutions.iter();
    for part in parts {
        match part {
            Part::Text(t) => out.extend_from_slice(t),
            Part::Conflict { ours, theirs, .. } => match choices.next().ok_or_else(|| GitError::new("Resolve every conflict first."))? {
                Resolution::Ours => out.extend_from_slice(ours),
                Resolution::Theirs => out.extend_from_slice(theirs),
                Resolution::OursThenTheirs => { out.extend_from_slice(ours); out.extend_from_slice(theirs); }
                Resolution::TheirsThenOurs => { out.extend_from_slice(theirs); out.extend_from_slice(ours); }
                Resolution::Custom { text } => out.extend_from_slice(&custom_bytes(text, eol)),
            },
        }
    }
    if choices.next().is_some() {
        return Err(GitError::new("The file changed since it was shown. Reopen it."));
    }
    if out.split(|b| *b == b'\n').any(|l| is_marker(l, b"<<<<<<<") || is_marker(l, b">>>>>>>")) {
        return Err(GitError::new("The result still has conflict markers. Edit them out first."));
    }
    Ok(out)
}

fn shown(parts: Vec<Part>) -> Vec<ShownPart> {
    let s = |b: &[u8]| String::from_utf8_lossy(b).into_owned();
    parts.into_iter().map(|p| match p {
        Part::Text(t) => ShownPart::Text { text: s(&t) },
        Part::Conflict { ours, base, theirs, ours_label, theirs_label } =>
            ShownPart::Conflict { ours: s(&ours), base: base.as_deref().map(s), theirs: s(&theirs), ours_label, theirs_label },
    }).collect()
}

/// The conflicted file's parts, or None when it has no readable markers (deleted on one side, binary, already edited).
pub fn read(repo: &Path, path: &str) -> GitResult<Option<Vec<ShownPart>>> {
    let bytes = std::fs::read(repo.join(path)).map_err(|e| GitError::new(format!("Couldn't read {path}: {e}")))?;
    Ok(parse(&bytes).map(shown))
}

/// Writes the resolved file and stages it (marks the conflict resolved).
pub fn resolve(repo: &Path, path: &str, resolutions: &[Resolution]) -> GitResult<()> {
    let file = repo.join(path);
    let bytes = std::fs::read(&file).map_err(|e| GitError::new(format!("Couldn't read {path}: {e}")))?;
    let parts = parse(&bytes).ok_or_else(|| GitError::new("The file has no conflict markers any more. Reopen it."))?;
    let merged = merge(&parts, resolutions, eol_of(&bytes))?;
    std::fs::write(&file, merged).map_err(|e| GitError::new(format!("Couldn't write {path}: {e}")))?;
    git(repo, &["add", "--", path], Access::Write).map(|_| ())
}

/// Puts the conflict markers back as git first wrote them (only while the file is still unmerged).
pub fn restart(repo: &Path, path: &str) -> GitResult<()> {
    git(repo, &["checkout", "-m", "--", path], Access::Write).map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    const FILE: &[u8] = b"top\r\n<<<<<<< HEAD\r\nours 1\r\n||||||| base\r\nbase 1\r\n=======\r\ntheirs 1\r\n>>>>>>> topic\r\nmiddle\r\n<<<<<<< HEAD\r\nours 2\r\n=======\r\ntheirs 2\r\n>>>>>>> topic\r\nend";

    #[test]
    fn reads_parts_with_labels_and_base() {
        let parts = parse(FILE).unwrap();
        assert_eq!(parts.len(), 5);
        assert_eq!(parts[1], Part::Conflict {
            ours: b"ours 1\r\n".to_vec(), base: Some(b"base 1\r\n".to_vec()), theirs: b"theirs 1\r\n".to_vec(),
            ours_label: "HEAD".into(), theirs_label: "topic".into(),
        });
        assert_eq!(parts[4], Part::Text(b"end".to_vec()), "no newline at the end is kept");
    }

    #[test]
    fn merges_each_way_keeping_crlf() {
        let parts = parse(FILE).unwrap();
        let both = merge(&parts, &[Resolution::OursThenTheirs, Resolution::Theirs], b"\r\n").unwrap();
        assert_eq!(both, b"top\r\nours 1\r\ntheirs 1\r\nmiddle\r\ntheirs 2\r\nend");
        let custom = merge(&parts, &[Resolution::Custom { text: "mine\nalso mine\n".into() }, Resolution::Ours], b"\r\n").unwrap();
        assert_eq!(custom, b"top\r\nmine\r\nalso mine\r\nmiddle\r\nours 2\r\nend");
        let dropped = merge(&parts, &[Resolution::Custom { text: String::new() }, Resolution::TheirsThenOurs], b"\r\n").unwrap();
        assert_eq!(dropped, b"top\r\nmiddle\r\ntheirs 2\r\nours 2\r\nend");
    }

    #[test]
    fn refuses_missing_choices_and_leftover_markers() {
        let parts = parse(FILE).unwrap();
        assert!(merge(&parts, &[Resolution::Ours], b"\n").is_err());
        assert!(merge(&parts, &[Resolution::Ours, Resolution::Ours, Resolution::Ours], b"\n").is_err());
        let marker = Resolution::Custom { text: "<<<<<<< HEAD\nx".into() };
        assert!(merge(&parts, &[marker, Resolution::Ours], b"\n").is_err());
    }

    #[test]
    fn sends_camel_case_fields_to_the_screen() {
        let json = serde_json::to_value(shown(parse(FILE).unwrap())).unwrap();
        let conflict = &json[1];
        assert_eq!(conflict["kind"], "conflict");
        assert_eq!(conflict["oursLabel"], "HEAD");
        assert_eq!(conflict["theirsLabel"], "topic");
        assert_eq!(json[0]["kind"], "text");
    }

    #[test]
    fn rejects_files_without_paired_markers() {
        assert!(parse(b"plain\nfile\n").is_none());
        assert!(parse(b"<<<<<<< HEAD\nunfinished\n").is_none());
        assert!(parse(b"a <<<<<<< not at line start\n").is_none());
    }
}
