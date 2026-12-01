//! Author avatars: only avatars registered on the remote server this repository pushes to (never borrows a matching name from another server).
//! GitLab remotes look the user up by name (self-hosted GitLab has no public emails, so email lookup fails; only when exactly one matches),
//! GitHub remotes ask for the account linked to the commit. Uses the token git uses for that host.
//! Fetched avatars stay in the app cache folder for 7 days, misses for one day.
//! GitLab answers people without a picture with a Gravatar URL that draws a generated pattern (d=identicon); only a
//! real Gravatar picture is taken from it, so the page can go on to its next source (GitHub by email) for the rest.

use crate::git::config::stored_token;
use crate::settings::Account;
use base64::Engine;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::io::Read;
use std::path::Path;
use std::time::Duration;

const HIT_TTL: Duration = Duration::from_secs(7 * 24 * 3600);
const MISS_TTL: Duration = Duration::from_secs(24 * 3600);
const MAX_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Deserialize)]
struct GitLabUser {
    name: String,
    avatar_url: Option<String>,
}

fn cache_key(name: &str, email: &str) -> String {
    // v2: entries from before GitLab's generated Gravatar patterns were skipped are not reused.
    let digest = Sha256::digest(format!("v2\n{}\n{}", name.trim(), email.trim().to_lowercase()).as_bytes());
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

fn is_fresh(path: &Path, ttl: Duration) -> bool {
    std::fs::metadata(path).and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|age| age < ttl)
}

fn sniff_mime(bytes: &[u8]) -> Option<&'static str> {
    match bytes {
        [0x89, b'P', b'N', b'G', ..] => Some("image/png"),
        [0xFF, 0xD8, ..] => Some("image/jpeg"),
        [b'G', b'I', b'F', b'8', ..] => Some("image/gif"),
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => Some("image/webp"),
        _ => None,
    }
}

pub(crate) fn data_url(bytes: &[u8]) -> Option<String> {
    let mime = sniff_mime(bytes)?;
    Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

/// Some(result) when cached, None when missing or stale.
fn cached(dir: &Path, key: &str) -> Option<Option<String>> {
    let img = dir.join(format!("{key}.bin"));
    if is_fresh(&img, HIT_TTL) {
        return std::fs::read(&img).ok().map(|b| data_url(&b));
    }
    is_fresh(&dir.join(format!("{key}.miss")), MISS_TTL).then_some(None)
}

fn remember(dir: &Path, key: &str, bytes: Option<&[u8]>) {
    let _ = std::fs::create_dir_all(dir);
    let _ = match bytes {
        Some(b) => std::fs::write(dir.join(format!("{key}.bin")), b),
        None => std::fs::write(dir.join(format!("{key}.miss")), b""),
    };
}

pub(crate) fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new().timeout(Duration::from_secs(8)).build()
}

/// Avatar URL when the name matches exactly one person.
fn find_avatar_url(agent: &ureq::Agent, host: &str, token: &str, name: &str) -> Option<String> {
    let users: Vec<GitLabUser> = agent
        .get(&format!("https://{host}/api/v4/users"))
        .query("search", name)
        .set("PRIVATE-TOKEN", token)
        .call().ok()?
        .into_json().ok()?;
    let mut exact = users.into_iter().filter(|u| u.name.trim() == name.trim());
    let first = exact.next()?;
    if exact.next().is_some() {
        return None;
    }
    first.avatar_url
}

/// Avatar file. Attaches the token only for the same server URL (so the token never leaks elsewhere).
pub(crate) fn download(agent: &ureq::Agent, host: &str, token: &str, url: &str) -> Option<Vec<u8>> {
    let same_host = url.strip_prefix("https://").is_some_and(|rest| rest.split('/').next() == Some(host));
    let mut req = agent.get(url);
    if same_host {
        req = req.set("PRIVATE-TOKEN", token);
    }
    let mut bytes = Vec::new();
    req.call().ok()?.into_reader().take(MAX_BYTES).read_to_end(&mut bytes).ok()?;
    sniff_mime(&bytes).map(|_| bytes)
}

fn host_of(url: &str) -> Option<(String, usize)> {
    let rest = url.split_once("://").map(|(_, r)| r.split_once('@').map_or(r, |(_, h)| h))
        .or_else(|| url.split_once('@').map(|(_, r)| r))?;
    let (host, path) = rest.split_once([':', '/'])?;
    let depth = path.trim_end_matches(".git").split('/').filter(|s| !s.is_empty() && s.parse::<u16>().is_err()).count();
    Some((host.to_lowercase(), depth))
}

/// Remotes to ask for avatars. Keeps the given remote order (current branch's remote first).
#[derive(Debug, Clone, PartialEq)]
pub enum Source {
    GitLab(String),
    GitHub { owner: String, repo: String },
}

/// Tells GitHub from GitLab per remote URL. Account settings are used only to say "this host is GitLab".
pub fn sources(accounts: &[Account], remote_urls: &[String]) -> Vec<Source> {
    let is_gitlab_account = |host: &str| accounts.iter().any(|a| a.provider == "gitlab" && a.host.eq_ignore_ascii_case(host));
    let mut list = Vec::new();
    for url in remote_urls {
        let Some((host, depth)) = host_of(url) else { continue };
        let source = if host == "github.com" {
            github_repo(url).map(|(owner, repo)| Source::GitHub { owner, repo })
        } else if host.contains("gitlab") || depth >= 3 || is_gitlab_account(&host) {
            Some(Source::GitLab(host))
        } else {
            None
        };
        if let Some(s) = source.filter(|s| !list.contains(s)) {
            list.push(s);
        }
    }
    list
}

/// git@github.com:owner/repo.git, https://github.com/owner/repo → (owner, repo)
fn github_repo(url: &str) -> Option<(String, String)> {
    let path = url.split_once("github.com").map(|(_, p)| p.trim_start_matches([':', '/']))?;
    let mut parts = path.trim_end_matches('/').trim_end_matches(".git").split('/');
    Some((parts.next()?.to_string(), parts.next()?.to_string()))
}

/// A Gravatar URL asks for the real picture only (d=404: missing gives 404, not a generated pattern); others are unchanged.
fn real_picture_only(url: &str) -> String {
    let (base, query) = url.split_once('?').unwrap_or((url, ""));
    let host = base.split("://").nth(1).and_then(|r| r.split('/').next()).unwrap_or("");
    if !(host == "gravatar.com" || host.ends_with(".gravatar.com")) {
        return url.to_string();
    }
    let mut params: Vec<&str> = query.split('&').filter(|p| !p.is_empty() && !p.starts_with("d=") && !p.starts_with("default=")).collect();
    params.push("d=404");
    format!("{base}?{}", params.join("&"))
}

fn fetch_gitlab(agent: &ureq::Agent, home: &Path, host: &str, name: &str) -> Option<Vec<u8>> {
    let token = stored_token(home, host)?;
    let url = find_avatar_url(agent, host, &token, name)?;
    download(agent, host, &token, &real_picture_only(&url))
}

/// Avatar of the account GitHub links as this commit's author. Uses the token if any (rate limit), otherwise asks anonymously.
fn fetch_github(agent: &ureq::Agent, home: &Path, owner: &str, repo: &str, oid: &str) -> Option<Vec<u8>> {
    if oid.is_empty() || !oid.chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    let mut req = agent
        .get(&format!("https://api.github.com/repos/{owner}/{repo}/commits/{oid}"))
        .set("Accept", "application/vnd.github+json")
        .set("User-Agent", "Sprig");
    if let Some(token) = stored_token(home, "github.com") {
        req = req.set("Authorization", &format!("Bearer {token}"));
    }
    let commit: serde_json::Value = req.call().ok()?.into_json().ok()?;
    let url = commit["author"]["avatar_url"].as_str()?;
    download(agent, "api.github.com", "", &format!("{url}{}s=64", if url.contains('?') { "&" } else { "?" }))
}

fn fetch_from(agent: &ureq::Agent, home: &Path, source: &Source, name: &str, oid: &str) -> Option<Vec<u8>> {
    match source {
        Source::GitLab(host) => fetch_gitlab(agent, home, host, name),
        Source::GitHub { owner, repo } => fetch_github(agent, home, owner, repo, oid),
    }
}

/// Checks the cache first, then asks each remote in turn. Caches the result (misses included).
pub fn lookup(cache_dir: &Path, home: &Path, sources: &[Source], name: &str, email: &str, oid: &str) -> Option<String> {
    let key = cache_key(name, email);
    if let Some(hit) = cached(cache_dir, &key) {
        return hit;
    }
    let agent = agent();
    let bytes = sources.iter().find_map(|s| fetch_from(&agent, home, s, name, oid));
    remember(cache_dir, &key, bytes.as_deref());
    bytes.and_then(|b| data_url(&b))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gravatar_urls_ask_for_the_real_picture_only() {
        assert_eq!(real_picture_only("https://secure.gravatar.com/avatar/abc?s=80&d=identicon"), "https://secure.gravatar.com/avatar/abc?s=80&d=404");
        assert_eq!(real_picture_only("https://www.gravatar.com/avatar/abc?default=retro"), "https://www.gravatar.com/avatar/abc?d=404");
        assert_eq!(real_picture_only("https://gravatar.com/avatar/abc"), "https://gravatar.com/avatar/abc?d=404");
        let uploaded = "https://gitlab.example.com/uploads/-/system/user/avatar/7/me.png?width=64";
        assert_eq!(real_picture_only(uploaded), uploaded, "pictures uploaded to GitLab are kept as they are");
        assert_eq!(real_picture_only("https://evil.example/gravatar.com/x?d=identicon"), "https://evil.example/gravatar.com/x?d=identicon");
    }

    #[test]
    fn only_the_repository_remotes_are_sources_in_order() {
        // A server only in accounts (gitlab.example.com) isn't a remote, so it isn't asked
        let accounts = vec![
            Account { provider: "gitlab".into(), host: "gitlab.example.com".into(), username: "me".into() },
            Account { provider: "gitlab".into(), host: "code.example.org".into(), username: "me".into() },
        ];
        let remotes = vec![
            "https://git.example.com/team/apps/web/service.git".to_string(),
            "git@github.com:me/app.git".to_string(),
            "ssh://git@code.example.org:2222/a/b.git".to_string(),
            "https://plain.example.net/x/y.git".to_string(),
        ];
        assert_eq!(sources(&accounts, &remotes), vec![
            Source::GitLab("git.example.com".into()),
            Source::GitHub { owner: "me".into(), repo: "app".into() },
            Source::GitLab("code.example.org".into()),
        ]);
    }

    #[test]
    fn caches_hits_and_misses() {
        let dir = tempfile::tempdir().unwrap();
        let png = [0x89, b'P', b'N', b'G', 0, 0];
        remember(dir.path(), "a", Some(&png));
        remember(dir.path(), "b", None);
        assert!(cached(dir.path(), "a").unwrap().unwrap().starts_with("data:image/png;base64,"));
        assert_eq!(cached(dir.path(), "b"), Some(None));
        assert_eq!(cached(dir.path(), "c"), None);
    }
}
