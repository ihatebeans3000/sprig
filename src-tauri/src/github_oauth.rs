//! GitHub sign-in (OAuth Device Flow). The app gets a short code from GitHub and shows it; once the user enters
//! it in the browser and approves, the app receives a token. Only the client_id of an OAuth App with Device Flow enabled is needed;
//! no client secret. OAuth App tokens don't expire, so they can go into the git credential helper as now.
//! The token is never passed to the frontend (JS) (commands_github stores it directly).

use crate::avatars::agent;
use crate::git::{GitError, GitResult};
use serde::Serialize;
use serde_json::Value;

const DEVICE_CODE_URL: &str = "https://github.com/login/device/code";
const TOKEN_URL: &str = "https://github.com/login/oauth/access_token";
const DEVICE_GRANT: &str = "urn:ietf:params:oauth:grant-type:device_code";
/// Read and push private repositories (repo), list organization repositories (read:org), push commits touching workflow files (workflow).
pub const SCOPES: &str = "repo read:org workflow";

/// Sprig OAuth App registered on GitHub (Device Flow on). A public value, so it lives in code (no secret used).
const SPRIG_CLIENT_ID: &str = "Ov23li77ikA4LxRbhvLo";

/// Order: SPRIG_GITHUB_CLIENT_ID at runtime, value baked in at build, value in code (swap in another app for testing).
pub fn client_id() -> Option<String> {
    let at_run = std::env::var("SPRIG_GITHUB_CLIENT_ID").ok();
    let chosen = at_run.or(option_env!("SPRIG_GITHUB_CLIENT_ID").map(str::to_string)).unwrap_or_else(|| SPRIG_CLIENT_ID.to_string());
    Some(chosen.trim().to_string()).filter(|s| !s.is_empty())
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DeviceCode {
    pub device_code: String,
    /// Code the user enters in the browser (ABCD-1234).
    pub user_code: String,
    pub verification_uri: String,
    /// Seconds the code stays valid (usually 900).
    pub expires_in: u64,
    /// Polling interval in seconds (usually 5).
    pub interval: u64,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Poll {
    Pending,
    /// Polled too often. Slow down to this interval (seconds).
    SlowDown(u64),
    Expired,
    Denied,
    Done(String),
}

fn missing_client_id() -> GitError {
    GitError::new("This build of Sprig has no GitHub client ID, so GitHub sign-in is off. Use a token instead.")
}

/// Turns a GitHub error code into human-readable text.
fn explain(code: &str, description: Option<&str>) -> GitError {
    GitError::new(match code {
        "device_flow_disabled" => "Device Flow is turned off for Sprig's GitHub app. Turn on \"Enable Device Flow\" in the app's settings on GitHub.".to_string(),
        "incorrect_client_credentials" | "Not Found" => "GitHub doesn't know Sprig's client ID. Check the client ID this build uses.".to_string(),
        _ => format!("GitHub refused the sign-in: {}", description.unwrap_or(code)),
    })
}

/// Code request response. Rejected unless the URL to open in the browser is github.com.
pub fn read_device_code(v: &Value) -> GitResult<DeviceCode> {
    if let Some(code) = v["error"].as_str() {
        return Err(explain(code, v["error_description"].as_str()));
    }
    let s = |k: &str| v[k].as_str().map(str::to_string).filter(|x| !x.is_empty());
    let unexpected = || GitError::new("GitHub answered the sign-in request in an unexpected way.");
    let uri = s("verification_uri").ok_or_else(unexpected)?;
    if !uri.starts_with("https://github.com/") {
        return Err(unexpected());
    }
    Ok(DeviceCode {
        device_code: s("device_code").ok_or_else(unexpected)?,
        user_code: s("user_code").ok_or_else(unexpected)?,
        verification_uri: uri,
        expires_in: v["expires_in"].as_u64().unwrap_or(900),
        interval: v["interval"].as_u64().unwrap_or(5).max(1),
    })
}

/// Token poll response. GitHub returns 200 even while pending or denied and puts the reason in error.
/// Expiring tokens (the app's "Expire user access tokens" setting) are refused. Refresh isn't supported yet, so storing one would break push hours later.
pub fn read_poll(v: &Value) -> GitResult<Poll> {
    if let Some(token) = v["access_token"].as_str().filter(|t| !t.is_empty()) {
        if v.get("refresh_token").is_some() || v.get("expires_in").is_some() {
            return Err(GitError::new("GitHub gave a token that expires in a few hours, and Sprig can't renew it yet. Turn off \"Expire user access tokens\" in Sprig's app settings on GitHub, then sign in again."));
        }
        return Ok(Poll::Done(token.to_string()));
    }
    match v["error"].as_str() {
        Some("authorization_pending") => Ok(Poll::Pending),
        Some("slow_down") => Ok(Poll::SlowDown(v["interval"].as_u64().unwrap_or(10))),
        Some("expired_token") => Ok(Poll::Expired),
        Some("access_denied") => Ok(Poll::Denied),
        Some(code) => Err(explain(code, v["error_description"].as_str())),
        None => Err(GitError::new("GitHub answered the sign-in check in an unexpected way.")),
    }
}

/// Posts the form and gets the JSON response. Passes it through even on 4xx if the body has error.
fn post_form(url: &str, form: &[(&str, &str)]) -> GitResult<Value> {
    let res = agent().post(url).set("Accept", "application/json").set("User-Agent", "Sprig").send_form(form);
    let reply = match res {
        Ok(r) => r,
        Err(ureq::Error::Status(_, r)) => r,
        Err(e) => return Err(GitError::new(format!("Could not reach GitHub: {e}"))),
    };
    reply.into_json().map_err(|e| GitError::new(format!("Unexpected answer from GitHub: {e}")))
}

/// Requests a code (the code to show and the URL to open in the browser).
pub fn start() -> GitResult<DeviceCode> {
    let id = client_id().ok_or_else(missing_client_id)?;
    read_device_code(&post_form(DEVICE_CODE_URL, &[("client_id", &id), ("scope", SCOPES)])?)
}

/// Asks once whether it was approved. The caller keeps the interval.
pub fn poll(device_code: &str) -> GitResult<Poll> {
    let id = client_id().ok_or_else(missing_client_id)?;
    read_poll(&post_form(TOKEN_URL, &[("client_id", &id), ("device_code", device_code), ("grant_type", DEVICE_GRANT)])?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// Requests a code from real GitHub (manual only): cargo test live_github_start -- --ignored --nocapture
    /// An unknown ID should print the "client ID" hint, a valid ID a code (the code is discarded unused).
    #[test]
    #[ignore]
    fn live_github_start() {
        match start() {
            Ok(d) => println!("LIVE ok: user code {} chars, page {}, interval {}", d.user_code.len(), d.verification_uri, d.interval),
            Err(e) => println!("LIVE error: {}", e.message),
        }
    }

    #[test]
    fn reads_device_code() {
        let v = json!({ "device_code": "dc", "user_code": "WDJB-MJHT", "verification_uri": "https://github.com/login/device", "expires_in": 899, "interval": 5 });
        let d = read_device_code(&v).unwrap();
        assert_eq!((d.user_code.as_str(), d.expires_in, d.interval), ("WDJB-MJHT", 899, 5));
    }

    #[test]
    fn refuses_a_page_outside_github() {
        let v = json!({ "device_code": "dc", "user_code": "X", "verification_uri": "https://evil.example.com/login/device" });
        assert!(read_device_code(&v).is_err());
        let off = json!({ "error": "device_flow_disabled", "error_description": "Device Flow must be explicitly enabled for this App" });
        assert!(read_device_code(&off).unwrap_err().message.contains("Enable Device Flow"));
    }

    #[test]
    fn reads_each_poll_answer() {
        assert_eq!(read_poll(&json!({ "error": "authorization_pending" })).unwrap(), Poll::Pending);
        assert_eq!(read_poll(&json!({ "error": "slow_down", "interval": 10 })).unwrap(), Poll::SlowDown(10));
        assert_eq!(read_poll(&json!({ "error": "expired_token" })).unwrap(), Poll::Expired);
        assert_eq!(read_poll(&json!({ "error": "access_denied" })).unwrap(), Poll::Denied);
        assert_eq!(read_poll(&json!({ "access_token": "gho_x", "token_type": "bearer", "scope": "repo" })).unwrap(), Poll::Done("gho_x".into()));
        assert!(read_poll(&json!({ "error": "incorrect_device_code" })).is_err());
        let expiring = json!({ "access_token": "ghu_x", "expires_in": 28800, "refresh_token": "ghr_x", "token_type": "bearer" });
        assert!(read_poll(&expiring).unwrap_err().message.contains("Expire user access tokens"));
        assert!(read_poll(&json!({})).is_err());
    }
}
