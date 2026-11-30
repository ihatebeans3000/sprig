//! GitHub sign-in commands. The frontend gets a code from start and shows it, then calls poll every interval.
//! Once approved, this checks the username with the token, stores it in the git credential helper and adds it to the account list.
//! The token is never passed to the frontend.

use crate::commands::{blocking, home_dir};
use crate::commands_app::add_account;
use crate::github_oauth::{self, DeviceCode, Poll};
use crate::git::GitResult;
use crate::settings::Account;
use serde::Serialize;
use tauri::Runtime;

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum SignInPoll {
    Pending,
    SlowDown { interval: u64 },
    Expired,
    Denied,
    Done { username: String, accounts: Vec<Account> },
}

/// Whether this build has a GitHub client ID (if not, the frontend shows token entry only).
#[tauri::command]
pub async fn github_sign_in_ready() -> bool {
    github_oauth::client_id().is_some()
}

#[tauri::command]
pub async fn github_sign_in_start() -> GitResult<DeviceCode> {
    blocking(github_oauth::start).await
}

#[tauri::command]
pub async fn github_sign_in_poll<R: Runtime>(app: tauri::AppHandle<R>, device_code: String) -> GitResult<SignInPoll> {
    let token = match blocking(move || github_oauth::poll(&device_code)).await? {
        Poll::Pending => return Ok(SignInPoll::Pending),
        Poll::SlowDown(interval) => return Ok(SignInPoll::SlowDown { interval }),
        Poll::Expired => return Ok(SignInPoll::Expired),
        Poll::Denied => return Ok(SignInPoll::Denied),
        Poll::Done(token) => token,
    };
    let t = token.clone();
    let profile = blocking(move || crate::accounts_api::verify(&home_dir(), "github", "github.com", "", &t)).await?;
    let account = Account { provider: "github".into(), host: "github.com".into(), username: profile.username.clone() };
    let accounts = add_account(app, account, token).await?;
    Ok(SignInPoll::Done { username: profile.username, accounts })
}
