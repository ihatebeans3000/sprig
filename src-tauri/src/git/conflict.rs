//! Finishing a conflicted file from the conflict editor. The edited text is saved like any edit in the file view
//! (line endings and BOM kept, refused if the file changed on disk since it was read) and staged, which marks the
//! conflict resolved. Refused while conflict markers remain. "Start over" puts git's markers back (checkout -m).

use super::runner::{git, Access, GitError, GitResult};
use crate::workfile;
use std::path::Path;

fn is_marker(line: &str, marker: &str) -> bool {
    line.strip_prefix(marker).is_some_and(|rest| rest.is_empty() || rest.starts_with(' ') || rest.starts_with('\r'))
}

/// Whether the text still has a conflict's opening or closing marker line.
pub fn has_markers(text: &str) -> bool {
    text.lines().any(|l| is_marker(l, "<<<<<<<") || is_marker(l, ">>>>>>>"))
}

/// Saves the resolved text (with the file's line ending and BOM) and stages it.
pub fn resolve_text(repo: &Path, path: &str, text: &str, expected_hash: &str, line_ending: &str, bom: bool) -> GitResult<()> {
    if has_markers(text) {
        return Err(GitError::new("Conflict markers are still in the file. Resolve every conflict first."));
    }
    workfile::save(repo, path, text, expected_hash, line_ending, bom)?;
    git(repo, &["add", "--", path], Access::Write).map(|_| ())
}

/// Puts the conflict markers back as git first wrote them (only while the file is still unmerged).
pub fn restart(repo: &Path, path: &str) -> GitResult<()> {
    git(repo, &["checkout", "-m", "--", path], Access::Write).map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::has_markers;

    #[test]
    fn finds_only_whole_marker_lines() {
        assert!(has_markers("a\n<<<<<<< HEAD\nb\n=======\nc\n>>>>>>> topic\n"));
        assert!(has_markers("a\r\n>>>>>>>\r\n"));
        assert!(!has_markers("a <<<<<<< inside a line\n// =======\nok\n"));
        assert!(!has_markers("<<<<<<<<< nine of them\n"));
    }
}
