//! Hosting account check: calls each service's "current user" API with the token to get the username and avatar.
//! An empty token falls back to the token git already uses for that host (keychain).

use crate::avatars::{agent, data_url, download};
use crate::git::config::stored_token;
use crate::git::{GitError, GitResult};
use serde::Serialize;
use serde_json::Value;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub username: String,
    pub name: Option<String>,
    /// data URL. None when the server won't serve the avatar with the token (e.g. self-hosted GitLab).
    pub avatar: Option<String>,
}

/// (API URL, auth header name, header value, host to fetch the avatar from)
pub(crate) fn endpoint(provider: &str, host: &str, username: &str, token: &str) -> GitResult<(String, &'static str, String)> {
    use base64::Engine;
    Ok(match provider {
        "github" if host == "github.com" => ("https://api.github.com/user".into(), "Authorization", format!("Bearer {token}")),
        "github" => (format!("https://{host}/api/v3/user"), "Authorization", format!("Bearer {token}")),
        "gitlab" => (format!("https://{host}/api/v4/user"), "PRIVATE-TOKEN", token.to_string()),
        "gitea" => (format!("https://{host}/api/v1/user"), "Authorization", format!("token {token}")),
        "bitbucket" => {
            let basic = base64::engine::general_purpose::STANDARD.encode(format!("{username}:{token}"));
            ("https://api.bitbucket.org/2.0/user".into(), "Authorization", format!("Basic {basic}"))
        }
        _ => return Err(GitError::new("This kind of account can't be checked. It is saved as entered.")),
    })
}

fn read_profile(provider: &str, v: &Value) -> Option<(String, Option<String>, Option<String>)> {
    let s = |k: &str| v[k].as_str().map(str::to_string).filter(|x| !x.is_empty());
    match provider {
        "github" | "gitea" => Some((s("login")?, s("name").or(s("full_name")), s("avatar_url"))),
        "gitlab" => Some((s("username")?, s("name"), s("avatar_url"))),
        "bitbucket" => Some((s("username").or(s("nickname"))?, s("display_name"), v["links"]["avatar"]["href"].as_str().map(str::to_string))),
        _ => None,
    }
}

fn explain(status: u16) -> String {
    match status {
        401 | 403 => "The server refused the token. Check that it is still valid and has the read_user (GitLab) or read:user (GitHub) scope.".into(),
        404 => "Nothing answered at that address. Check the host.".into(),
        s => format!("The server answered with status {s}."),
    }
}

pub fn verify(home: &Path, provider: &str, host: &str, username: &str, token: &str) -> GitResult<Profile> {
    let token = match token.trim() {
        "" => stored_token(home, host).ok_or_else(|| GitError::new("Git has no token for this host. Paste a token."))?,
        t => t.to_string(),
    };
    let (url, header, value) = endpoint(provider, host, username, &token)?;
    let agent = agent();
    let res = agent.get(&url).set(header, &value).set("User-Agent", "Sprig").call();
    let body: Value = match res {
        Ok(r) => r.into_json().map_err(|e| GitError::new(format!("Unexpected answer from {host}: {e}")))?,
        Err(ureq::Error::Status(code, _)) => return Err(GitError::new(explain(code))),
        Err(e) => return Err(GitError::new(format!("Could not reach {host}: {e}"))),
    };
    let (username, name, avatar_url) = read_profile(provider, &body).ok_or_else(|| GitError::new("The server's answer had no user name."))?;
    let avatar = avatar_url.and_then(|u| download(&agent, host, &token, &u)).and_then(|b| data_url(&b));
    Ok(Profile { username, name, avatar })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Real server check (run manually only): SPRIG_LIVE=gitlab:host cargo test live -- --ignored --nocapture
    #[test]
    #[ignore]
    fn live_verify_with_stored_token() {
        let spec = std::env::var("SPRIG_LIVE").unwrap_or_default();
        let (provider, host) = spec.split_once(':').expect("SPRIG_LIVE=provider:host");
        let home = std::path::PathBuf::from(std::env::var("HOME").unwrap());
        match verify(&home, provider, host, "", "") {
            Ok(p) => println!("LIVE ok: username {} chars, name {}, avatar {}", p.username.chars().count(), p.name.is_some(), p.avatar.is_some()),
            Err(e) => println!("LIVE error: {}", e.message),
        }
    }

    #[test]
    fn reads_profiles_of_each_service() {
        let gh: Value = serde_json::json!({ "login": "octo", "name": "Octo Cat", "avatar_url": "https://avatars.githubusercontent.com/u/1" });
        assert_eq!(read_profile("github", &gh).unwrap().0, "octo");
        let gl: Value = serde_json::json!({ "username": "gildong", "name": "Zoë Müller", "avatar_url": null });
        assert_eq!(read_profile("gitlab", &gl).unwrap(), ("gildong".into(), Some("Zoë Müller".into()), None));
        let bb: Value = serde_json::json!({ "nickname": "bb", "display_name": "B B", "links": { "avatar": { "href": "https://x/a.png" } } });
        assert_eq!(read_profile("bitbucket", &bb).unwrap().2.as_deref(), Some("https://x/a.png"));
        assert!(endpoint("other", "h", "u", "t").is_err());
        assert!(endpoint("github", "ghe.example.com", "", "t").unwrap().0.ends_with("/api/v3/user"));
    }
}
