pub mod blame;
pub mod branch;
pub mod branch_start;
pub mod clone;
pub mod commit_details;
pub mod config;
pub mod conflict;
pub mod diff;
pub mod difftool;
pub mod files;
pub mod flow;
pub mod history;
pub mod lines;
pub mod log;
pub mod missing;
pub mod range;
pub mod rebase;
pub mod ops;
pub mod patch;
pub mod program;
pub mod refs;
pub mod remote;
pub mod repo;
pub mod runner;
pub mod show;
pub mod ssh_alias;
pub mod stash;
pub mod status;
pub mod submodule;
pub mod switch;
pub mod tag_moves;
pub mod undo;
pub mod worktree;
pub mod worktrees;
pub mod writes;

#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_ops;
#[cfg(test)]
mod tests_submodule;
#[cfg(test)]
mod tests_patch;
#[cfg(test)]
mod tests_flow;
#[cfg(test)]
mod tests_clone;
#[cfg(test)]
mod tests_lines;
#[cfg(test)]
mod tests_branch_start;
#[cfg(test)]
mod tests_worktree_remove;
#[cfg(test)]
mod tests_undo;
#[cfg(test)]
mod tests_rebase;
#[cfg(test)]
mod tests_conflict;
#[cfg(test)]
mod tests_switch;
#[cfg(test)]
mod tests_tag_moves;

pub use runner::{GitError, GitResult};
