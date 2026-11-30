//! Repositories that can be cloned from a connected account. Calls each service's API with the token git stores for that host
//! (the token never leaves this file). Most recently updated first, paging up to MAX_PAGES pages.

use crate::accounts_api::endpoint;
use crate::avatars::agent;
use crate::git::config::stored_token;
use crate::git::{GitError, GitResult};
use serde::Serialize;
use serde_json::Value;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HostedRepo {
    /// owner/name (GitLab: group/sub/name).
    pub full_name: String,
    pub description: Option<String>,
    /// None when the service doesn't say (GitLab simple list).
    pub is_private: Option<bool>,
    pub https_url: String,
    pub ssh_url: Option<String>,
    /// ISO 8601.
    pub updated_at: Option<String>,
}

const MAX_PAGES: usize = 10;

/// Items requested per page (each service has its own cap).
fn page_size(provider: &str) -> usize {
    if provider == "gitea" { 50 } else { 100 }
}

fn list_url(provider: &str, host: &str, page: usize) -> GitResult<String> {
    let n = page_size(provider);
    Ok(match provider {
        "github" if host == "github.com" => format!("https://api.github.com/user/repos?per_page={n}&page={page}&sort=updated&affiliation=owner,collaborator,organization_member"),
        "github" => format!("https://{host}/api/v3/user/repos?per_page={n}&page={page}&sort=updated&affiliation=owner,collaborator,organization_member"),
        "gitlab" => format!("https://{host}/api/v4/projects?membership=true&simple=true&order_by=last_activity_at&per_page={n}&page={page}"),
        "gitea" => format!("https://{host}/api/v1/user/repos?limit={n}&page={page}"),
        "bitbucket" => format!("https://api.bitbucket.org/2.0/repositories?role=member&sort=-updated_on&pagelen={n}&page={page}"),
        _ => return Err(GitError::new("Repositories can only be listed for GitHub, GitLab, Gitea and Bitbucket accounts.")),
    })
}

fn text(v: &Value, key: &str) -> Option<String> {
    v[key].as_str().map(str::to_string).filter(|s| !s.is_empty())
}

/// URL in Bitbucket's links.clone[] with a matching name.
fn bitbucket_link(v: &Value, name: &str) -> Option<String> {
    v["links"]["clone"].as_array()?.iter().find(|l| l["name"] == name).and_then(|l| text(l, "href"))
}

pub fn read_repo(provider: &str, v: &Value) -> Option<HostedRepo> {
    let repo = match provider {
        "github" | "gitea" => HostedRepo {
            full_name: text(v, "full_name")?, description: text(v, "description"), is_private: v["private"].as_bool(),
            https_url: text(v, "clone_url")?, ssh_url: text(v, "ssh_url"), updated_at: text(v, "updated_at"),
        },
        "gitlab" => HostedRepo {
            full_name: text(v, "path_with_namespace")?, description: text(v, "description"),
            is_private: text(v, "visibility").map(|s| s != "public"),
            https_url: text(v, "http_url_to_repo")?, ssh_url: text(v, "ssh_url_to_repo"), updated_at: text(v, "last_activity_at"),
        },
        "bitbucket" => HostedRepo {
            full_name: text(v, "full_name")?, description: text(v, "description"), is_private: v["is_private"].as_bool(),
            https_url: bitbucket_link(v, "https")?, ssh_url: bitbucket_link(v, "ssh"), updated_at: text(v, "updated_on"),
        },
        _ => return None,
    };
    Some(repo)
}

fn explain(status: u16, host: &str) -> String {
    match status {
        401 | 403 => format!("{host} refused the saved token for listing repositories. It needs repo (GitHub), read_api (GitLab) or repository read access."),
        404 => format!("{host} has no repository list at that address. Check the account's host."),
        s => format!("{host} answered with status {s}."),
    }
}

/// Fetches one page and returns its item array (Bitbucket nests it under values).
fn fetch_page(agent: &ureq::Agent, url: &str, auth: (&str, &str), host: &str) -> GitResult<Vec<Value>> {
    let body: Value = match agent.get(url).set(auth.0, auth.1).set("User-Agent", "Sprig").call() {
        Ok(r) => r.into_json().map_err(|e| GitError::new(format!("Unexpected answer from {host}: {e}")))?,
        Err(ureq::Error::Status(code, _)) => return Err(GitError::new(explain(code, host))),
        Err(e) => return Err(GitError::new(format!("Could not reach {host}: {e}"))),
    };
    let items = if body.is_array() { body } else { body["values"].clone() };
    Ok(items.as_array().cloned().unwrap_or_default())
}

pub fn list(home: &Path, provider: &str, host: &str, username: &str) -> GitResult<Vec<HostedRepo>> {
    let token = stored_token(home, host).ok_or_else(|| GitError::new(format!("Git has no saved token for {host}. Add the account again with a token.")))?;
    let (_, header, value) = endpoint(provider, host, username, &token)?;
    let agent = agent();
    let mut repos = Vec::new();
    for page in 1..=MAX_PAGES {
        let items = fetch_page(&agent, &list_url(provider, host, page)?, (header, &value), host)?;
        let is_last = items.len() < page_size(provider);
        repos.extend(items.iter().filter_map(|v| read_repo(provider, v)));
        if is_last {
            break;
        }
    }
    Ok(repos)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reads_repositories_of_each_service() {
        let gh = json!({ "full_name": "octo/hello", "private": true, "clone_url": "https://github.com/octo/hello.git", "ssh_url": "git@github.com:octo/hello.git", "updated_at": "2026-11-01T00:00:00Z", "description": null });
        let r = read_repo("github", &gh).unwrap();
        assert_eq!((r.full_name.as_str(), r.is_private, r.description), ("octo/hello", Some(true), None));
        let gl = json!({ "path_with_namespace": "mobile/apps/notes", "http_url_to_repo": "https://gl.example.com/mobile/apps/notes.git", "ssh_url_to_repo": "git@gl.example.com:mobile/apps/notes.git", "last_activity_at": "2026-11-02T00:00:00Z" });
        let r = read_repo("gitlab", &gl).unwrap();
        assert_eq!((r.full_name.as_str(), r.is_private), ("mobile/apps/notes", None));
        let bb = json!({ "full_name": "ws/tool", "is_private": false, "links": { "clone": [{ "name": "https", "href": "https://bitbucket.org/ws/tool.git" }, { "name": "ssh", "href": "git@bitbucket.org:ws/tool.git" }] } });
        let r = read_repo("bitbucket", &bb).unwrap();
        assert_eq!((r.https_url.as_str(), r.ssh_url.as_deref()), ("https://bitbucket.org/ws/tool.git", Some("git@bitbucket.org:ws/tool.git")));
        assert!(read_repo("github", &json!({ "full_name": "no/url" })).is_none(), "a repository without a clone address is skipped");
    }

    #[test]
    fn list_addresses_page_through_each_service() {
        assert!(list_url("github", "github.com", 2).unwrap().contains("api.github.com/user/repos?per_page=100&page=2"));
        assert!(list_url("github", "ghe.example.com", 1).unwrap().starts_with("https://ghe.example.com/api/v3/user/repos"));
        assert!(list_url("gitlab", "gl.example.com", 1).unwrap().contains("/api/v4/projects?membership=true"));
        assert!(list_url("gitea", "tea.example.com", 1).unwrap().contains("limit=50"));
        assert!(list_url("other", "x", 1).is_err());
    }

    /// Real server (manual only): SPRIG_LIVE=gitlab:host cargo test live_list -- --ignored --nocapture
    #[test]
    #[ignore]
    fn live_list_with_stored_token() {
        let spec = std::env::var("SPRIG_LIVE").unwrap_or_default();
        let (provider, host) = spec.split_once(':').expect("SPRIG_LIVE=provider:host");
        let home = std::path::PathBuf::from(std::env::var("HOME").unwrap());
        match list(&home, provider, host, "") {
            Ok(repos) => println!("LIVE ok: {} repositories, first has ssh {}", repos.len(), repos.first().map(|r| r.ssh_url.is_some()).unwrap_or(false)),
            Err(e) => println!("LIVE error: {}", e.message),
        }
    }
}
