//! User identity (user.name / user.email) and account credentials.
//! Passwords and tokens never go in app files; they're left to the git credential helper (keychain etc.).

use super::runner::{git, run, Access, GitError, GitResult};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Identity {
    pub name: String,
    pub email: String,
}

fn get(repo: &Path, scope: &str, key: &str) -> String {
    git(repo, &["config", scope, "--get", key], Access::Read)
        .map(|o| o.text().trim().to_string())
        .unwrap_or_default()
}

/// scope: "--global" or "--local".
pub fn identity(repo: &Path, scope: &str) -> Identity {
    Identity { name: get(repo, scope, "user.name"), email: get(repo, scope, "user.email") }
}

/// An empty value is removed from that scope (clearing local falls back to the global value).
pub fn set_identity(repo: &Path, scope: &str, id: &Identity) -> GitResult<()> {
    if scope != "--global" && scope != "--local" {
        return Err(GitError::new("Unknown config scope"));
    }
    for (key, value) in [("user.name", &id.name), ("user.email", &id.email)] {
        if value.trim().is_empty() {
            let _ = git(repo, &["config", scope, "--unset", key], Access::Write);
        } else {
            git(repo, &["config", scope, key, value.trim()], Access::Write)?;
        }
    }
    Ok(())
}

/// Configured credential helper name. Empty string if none.
pub fn credential_helper(repo: &Path) -> String {
    git(repo, &["config", "--get-all", "credential.helper"], Access::Read)
        .map(|o| o.text().lines().last().unwrap_or("").trim().to_string())
        .unwrap_or_default()
}

fn credential_input(host: &str, username: &str, secret: Option<&str>) -> String {
    let mut s = format!("protocol=https\nhost={host}\nusername={username}\n");
    if let Some(p) = secret {
        s.push_str(&format!("password={p}\n"));
    }
    s.push('\n');
    s
}

/// Stores the token in the helper. Later https push/fetch use it.
pub fn save_credential(repo: &Path, host: &str, username: &str, token: &str) -> GitResult<()> {
    if credential_helper(repo).is_empty() {
        return Err(GitError::new(
            "No credential helper is set up, so the token would not be saved. Set credential.helper first (for example osxkeychain or manager).",
        ));
    }
    let input = credential_input(host, username, Some(token));
    run(repo, &["credential", "approve"], Access::Write, Some(input.as_bytes()), &[0]).map(|_| ())
}

pub fn remove_credential(repo: &Path, host: &str, username: &str) -> GitResult<()> {
    let input = credential_input(host, username, None);
    run(repo, &["credential", "reject"], Access::Write, Some(input.as_bytes()), &[0]).map(|_| ())
}

/// The token git uses for this host (stored in the credential helper). Never prompts; None if absent.
pub fn stored_token(cwd: &Path, host: &str) -> Option<String> {
    let input = format!("protocol=https\nhost={host}\n\n");
    let out = run(cwd, &["credential", "fill"], Access::Read, Some(input.as_bytes()), &[0]).ok()?;
    out.text().lines().find_map(|l| l.strip_prefix("password=")).map(str::to_string).filter(|t| !t.is_empty())
}
