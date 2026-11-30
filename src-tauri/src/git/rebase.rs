//! Rewriting recent history of the current branch (interactive rebase) and rebasing it onto another branch.
//! Sprig writes the todo list itself and no editor ever opens: the sequence editor just copies a prepared file over
//! git's, other editors are `true`, and new messages come from files through `exec git commit --amend -F`.
//! Temporary files live in the git folder so they outlast a rebase that stops at a conflict.

use super::runner::{git, run_env, Access, GitError, GitResult};
use super::worktree::operation;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Action {
    Pick,
    /// Keep the change, use `message`.
    Reword,
    /// Fold into the commit above, use `message` for the combined commit.
    Squash,
    /// Fold into the commit above, keep that commit's message.
    Fixup,
    Drop,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Step {
    pub oid: String,
    pub action: Action,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PlanCommit {
    pub oid: String,
    pub subject: String,
    /// Full message (subject and body).
    pub message: String,
    pub author: String,
}

/// What can be rewritten from a commit up to HEAD, oldest first.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    /// The commit the rewritten ones are replayed onto; None when the range starts at the first commit.
    pub base: Option<String>,
    pub commits: Vec<PlanCommit>,
    /// Some of these commits are already on a remote branch (rewriting them needs a force push).
    pub is_pushed: bool,
}

/// How the rebase ended: done, or stopped at a conflict (the in-progress banner takes over).
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Outcome {
    Done,
    Stopped,
}

fn rev(repo: &Path, spec: &str) -> Option<String> {
    git(repo, &["rev-parse", "--verify", "-q", spec], Access::Read).ok().map(|o| o.text().trim().to_string())
}

/// Commits from `from` (inclusive) to HEAD, oldest first. Refuses merges and commits that aren't HEAD's ancestors.
pub fn plan(repo: &Path, from: &str) -> GitResult<Plan> {
    let from = rev(repo, &format!("{from}^{{commit}}")).ok_or_else(|| GitError::new("Unknown commit."))?;
    if git(repo, &["merge-base", "--is-ancestor", &from, "HEAD"], Access::Read).is_err() {
        return Err(GitError::new("That commit isn't on the current branch."));
    }
    let base = rev(repo, &format!("{from}^"));
    let range = base.as_ref().map(|b| format!("{b}..HEAD")).unwrap_or_else(|| "HEAD".into());
    if !git(repo, &["rev-list", "--merges", &range], Access::Read)?.text().trim().is_empty() {
        return Err(GitError::new("This range has merge commits, which can't be rewritten here."));
    }
    let out = git(repo, &["log", "--reverse", "--format=%H%x1f%s%x1f%an%x1f%B%x1e", &range], Access::Read)?;
    let commits = out.text().split('\u{1e}').filter_map(|rec| {
        let mut f = rec.trim_start_matches('\n').splitn(4, '\u{1f}');
        let (oid, subject, author) = (f.next()?.to_string(), f.next()?.to_string(), f.next()?.to_string());
        Some(PlanCommit { oid, subject, author, message: f.next()?.trim_end().to_string() })
    }).filter(|c| !c.oid.is_empty()).collect::<Vec<_>>();
    let is_pushed = !git(repo, &["branch", "-r", "--contains", &from], Access::Read)?.text().trim().is_empty();
    Ok(Plan { base, commits, is_pushed })
}

/// Single-quoted for sh (the exec and sequence-editor lines run through git's shell).
fn quoted(path: &Path) -> String {
    format!("'{}'", path.to_string_lossy().replace('\'', "'\\''"))
}

fn work_dir(repo: &Path) -> GitResult<PathBuf> {
    let git_dir = git(repo, &["rev-parse", "--absolute-git-dir"], Access::Read)?.text().trim().to_string();
    let dir = PathBuf::from(git_dir).join("sprig-rebase");
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).map_err(|e| GitError::new(format!("Couldn't prepare the rebase: {e}")))?;
    Ok(dir)
}

/// The todo file's lines. Reword and squash amend the message from a file right after the commit is applied.
fn todo_lines(steps: &[Step], dir: &Path) -> GitResult<Vec<String>> {
    let mut lines = Vec::new();
    for (i, s) in steps.iter().enumerate() {
        let word = match s.action { Action::Pick | Action::Reword => "pick", Action::Squash | Action::Fixup => "fixup", Action::Drop => "drop" };
        lines.push(format!("{word} {}", s.oid));
        if matches!(s.action, Action::Reword | Action::Squash) {
            let text = s.message.as_deref().map(str::trim).filter(|m| !m.is_empty())
                .ok_or_else(|| GitError::new("A reworded or squashed commit needs a message."))?;
            let file = dir.join(format!("message-{i}.txt"));
            fs::write(&file, format!("{text}\n")).map_err(|e| GitError::new(e.to_string()))?;
            lines.push(format!("exec git commit --amend --allow-empty --no-verify --cleanup=verbatim -F {}", quoted(&file)));
        }
    }
    Ok(lines)
}

/// The steps must list exactly the commits the plan showed, start with a kept commit and keep at least one.
fn check_steps(repo: &Path, from_plan: &Plan, steps: &[Step]) -> GitResult<()> {
    if operation(repo)?.is_some() {
        return Err(GitError::new("Finish or abort the merge or rebase in progress first."));
    }
    let fresh = plan(repo, &from_plan.commits.first().map(|c| c.oid.clone()).unwrap_or_default())?;
    let mut shown: Vec<&str> = steps.iter().map(|s| s.oid.as_str()).collect();
    let mut now: Vec<&str> = fresh.commits.iter().map(|c| c.oid.as_str()).collect();
    shown.sort_unstable();
    now.sort_unstable();
    if shown != now || fresh.base != from_plan.base {
        return Err(GitError::new("The branch changed since this list was made. Close it and try again."));
    }
    match steps.iter().find(|s| s.action != Action::Drop) {
        None => Err(GitError::new("Keep at least one commit (to remove them all, use reset).")),
        Some(s) if matches!(s.action, Action::Squash | Action::Fixup) => Err(GitError::new("The first kept commit can't be squashed: there is nothing above it.")),
        Some(_) => Ok(()),
    }
}

/// Runs a rebase that may stop at a conflict: then it reports Stopped instead of failing.
fn finish(repo: &Path, args: &[&str], env: &[(&str, String)]) -> GitResult<Outcome> {
    match run_env(repo, args, env) {
        Ok(_) => Ok(Outcome::Done),
        Err(_) if operation(repo)?.is_some() => Ok(Outcome::Stopped),
        Err(e) => Err(e),
    }
}

/// Rewrites the commits from the plan as the steps say (in their order, oldest first).
pub fn rewrite(repo: &Path, from_plan: &Plan, steps: &[Step]) -> GitResult<Outcome> {
    check_steps(repo, from_plan, steps)?;
    let dir = work_dir(repo)?;
    let todo = dir.join("todo");
    fs::write(&todo, todo_lines(steps, &dir)?.join("\n") + "\n").map_err(|e| GitError::new(e.to_string()))?;
    let onto = from_plan.base.clone().unwrap_or_else(|| "--root".into());
    let env = [("GIT_SEQUENCE_EDITOR", format!("cp {}", quoted(&todo))), ("GIT_EDITOR", "true".into())];
    finish(repo, &["-c", "rebase.autoSquash=false", "rebase", "-i", "--autostash", &onto], &env)
}

/// Replays the current branch onto another branch or commit.
pub fn onto(repo: &Path, upstream: &str) -> GitResult<Outcome> {
    if operation(repo)?.is_some() {
        return Err(GitError::new("Finish or abort the merge or rebase in progress first."));
    }
    if upstream.starts_with('-') {
        return Err(GitError::new("Unknown branch."));
    }
    finish(repo, &["rebase", "--autostash", upstream], &[("GIT_EDITOR", "true".into())])
}
