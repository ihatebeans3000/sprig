//! SSH host aliases. A remote like git@github-work:team/app.git names a Host entry in ~/.ssh/config whose HostName is
//! the real server (often to pick another key per account). Web addresses, the host's icon and avatar lookups need the
//! real name: ssh -G prints the settings it would use without connecting. Answers are kept for the app's lifetime.

use std::collections::HashMap;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

static CACHE: OnceLock<Mutex<HashMap<String, Option<String>>>> = OnceLock::new();

/// SSH-only endpoints (SSH over port 443, set up as HostName for github.com itself) and the web host they belong to.
const SSH_ONLY: [(&str, &str); 3] = [("ssh.github.com", "github.com"), ("altssh.gitlab.com", "gitlab.com"), ("altssh.bitbucket.org", "bitbucket.org")];

/// ssh -G doesn't connect, but a Match exec line in the config runs a command: don't let one hold up a reload.
const ASK_LIMIT: Duration = Duration::from_secs(2);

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
    let found = ask_ssh(alias, None).map(|h| web_host(&h)).filter(|h| !h.eq_ignore_ascii_case(alias));
    cache.lock().ok()?.insert(alias.to_string(), found.clone());
    found
}

/// The web host for a host name: an SSH-only endpoint becomes its site (ssh.github.com → github.com).
fn web_host(host: &str) -> String {
    SSH_ONLY.iter().find(|(ssh, _)| host.eq_ignore_ascii_case(ssh)).map_or_else(|| host.to_string(), |(_, web)| web.to_string())
}

/// config: another ssh config file instead of the user's (tests).
fn ask_ssh(alias: &str, config: Option<&Path>) -> Option<String> {
    let mut cmd = Command::new("ssh");
    if let Some(file) = config {
        cmd.arg("-F").arg(file);
    }
    cmd.args(["-G", alias]).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let mut child = cmd.spawn().ok()?;
    let started = Instant::now();
    while child.try_wait().ok()?.is_none() {
        if started.elapsed() > ASK_LIMIT {
            let _ = child.kill();
            let _ = child.wait();
            return None;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    let out = child.wait_with_output().ok().filter(|o| o.status.success())?;
    hostname_in(&String::from_utf8_lossy(&out.stdout))
}

/// The "hostname" line of ssh -G output.
fn hostname_in(config: &str) -> Option<String> {
    config.lines().find_map(|l| l.strip_prefix("hostname ")).map(|h| h.trim().to_lowercase()).filter(|h| !h.is_empty())
}

#[cfg(test)]
mod tests {
    use super::{ask_ssh, hostname_in, ssh_host_span, web_host};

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
    fn ssh_only_endpoints_count_as_their_site() {
        assert_eq!(web_host("ssh.github.com"), "github.com");
        assert_eq!(web_host("altssh.gitlab.com"), "gitlab.com");
        assert_eq!(web_host("altssh.bitbucket.org"), "bitbucket.org");
        assert_eq!(web_host("git.example.com"), "git.example.com");
    }

    /// Runs the real ssh -G against a config of its own (skipped where there is no ssh).
    #[test]
    fn asks_ssh_for_the_host_name() {
        if std::process::Command::new("ssh").arg("-V").output().is_err() {
            return;
        }
        let dir = tempfile::TempDir::new().unwrap();
        let config = dir.path().join("config");
        let lines = "Host github.com\n  HostName ssh.github.com\n  Port 443\nHost github-work\n  HostName github.com\n";
        std::fs::write(&config, lines).unwrap();
        let web = |alias: &str| ask_ssh(alias, Some(&config)).map(|h| web_host(&h));
        assert_eq!(web("github-work").as_deref(), Some("github.com"));
        assert_eq!(web("github.com").as_deref(), Some("github.com"), "SSH over 443 stays github.com");
        assert_eq!(web("plain-host").as_deref(), Some("plain-host"));
    }

    #[test]
    fn reads_the_hostname_line() {
        let out = "user git\nhostname github.com\nport 22\nidentityfile ~/.ssh/id_work\n";
        assert_eq!(hostname_in(out), Some("github.com".into()));
        assert_eq!(hostname_in("user git\n"), None);
    }
}
