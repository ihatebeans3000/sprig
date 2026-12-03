//! SSH host aliases. A remote like git@github-work:team/app.git names a Host entry in ~/.ssh/config whose HostName is
//! the real server (often to pick another key per account). Web addresses, the host's icon and avatar lookups need the
//! real name: ssh -G prints the settings it would use without connecting. Answers are kept for the app's lifetime.

use std::collections::HashMap;
use std::process::{Command, Stdio};
use std::sync::{Mutex, OnceLock};

static CACHE: OnceLock<Mutex<HashMap<String, Option<String>>>> = OnceLock::new();

/// The URL with an SSH host alias replaced by the real host name. None for other URLs (https, local paths) and for
/// hosts that aren't aliases.
pub fn resolved_url(url: &str) -> Option<String> {
    let (start, end) = ssh_host_span(url)?;
    let real = real_host(&url[start..end])?;
    Some(format!("{}{real}{}", &url[..start], &url[end..]))
}

/// Byte range of the host in ssh://[user@]host[:port]/path or [user@]host:path (the scp form).
fn ssh_host_span(url: &str) -> Option<(usize, usize)> {
    let (start, is_scp) = match url.find("://") {
        Some(i) if url[..i].ends_with("ssh") => (i + 3, false),
        Some(_) => return None,
        None => (0, true),
    };
    let rest = &url[start..];
    let authority = &rest[..rest.find(if is_scp { ':' } else { '/' })?];
    if is_scp && authority.contains(['/', '\\']) {
        return None;
    }
    let host_start = authority.rfind('@').map_or(0, |i| i + 1);
    let host_len = authority[host_start..].find(':').unwrap_or(authority.len() - host_start);
    // One letter before ":" is a Windows drive (C:\repo), not a host.
    (host_len > 1).then_some((start + host_start, start + host_start + host_len))
}

/// The HostName an alias stands for; None when it is already the real name or ssh can't tell.
fn real_host(alias: &str) -> Option<String> {
    let is_plain = !alias.starts_with('-') && alias.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c));
    if !is_plain {
        return None;
    }
    let cache = CACHE.get_or_init(Default::default);
    if let Some(hit) = cache.lock().ok()?.get(alias) {
        return hit.clone();
    }
    let found = ask_ssh(alias).filter(|h| !h.eq_ignore_ascii_case(alias));
    cache.lock().ok()?.insert(alias.to_string(), found.clone());
    found
}

fn ask_ssh(alias: &str) -> Option<String> {
    let mut cmd = Command::new("ssh");
    cmd.args(["-G", alias]).stdin(Stdio::null()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let out = cmd.output().ok().filter(|o| o.status.success())?;
    hostname_in(&String::from_utf8_lossy(&out.stdout))
}

/// The "hostname" line of ssh -G output.
fn hostname_in(config: &str) -> Option<String> {
    config.lines().find_map(|l| l.strip_prefix("hostname ")).map(|h| h.trim().to_lowercase()).filter(|h| !h.is_empty())
}

#[cfg(test)]
mod tests {
    use super::{hostname_in, ssh_host_span};

    fn host(url: &str) -> Option<&str> {
        ssh_host_span(url).map(|(s, e)| &url[s..e])
    }

    #[test]
    fn finds_the_host_of_ssh_urls_only() {
        assert_eq!(host("git@github-work:team/app.git"), Some("github-work"));
        assert_eq!(host("github-work:team/app.git"), Some("github-work"));
        assert_eq!(host("ssh://git@gitlab-corp:2222/group/app.git"), Some("gitlab-corp"));
        assert_eq!(host("git+ssh://me@gh/team/app"), Some("gh"));
        assert_eq!(host("https://github.com/team/app.git"), None);
        assert_eq!(host("file:///srv/app.git"), None);
        assert_eq!(host("/srv/app.git"), None);
        assert_eq!(host("../app"), None);
        assert_eq!(host("C:\\repos\\app"), None);
        assert_eq!(host("./a:b"), None);
    }

    #[test]
    fn reads_the_hostname_line() {
        let out = "user git\nhostname github.com\nport 22\nidentityfile ~/.ssh/id_work\n";
        assert_eq!(hostname_in(out), Some("github.com".into()));
        assert_eq!(hostname_in("user git\n"), None);
    }
}
