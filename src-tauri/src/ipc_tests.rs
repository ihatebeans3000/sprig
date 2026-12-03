//! Calls commands with exactly the JSON the frontend (src/lib/api.ts) sends.
//! The goal is to check that argument names (camelCase) and enum value shapes match the Rust side.
//! open_repo and recent, which use the settings folder, are left out since they touch the real user folder.

use serde_json::{json, Value};
use std::path::Path;
use tauri::ipc::{CallbackFn, InvokeBody};
use tauri::test::{get_ipc_response, mock_builder, INVOKE_KEY};
use tauri::webview::InvokeRequest;
use tauri::{WebviewWindow, WebviewWindowBuilder};
use tempfile::TempDir;

fn app_window() -> WebviewWindow<tauri::test::MockRuntime> {
    let app = crate::register_commands(mock_builder())
        .build(crate::app_context())
        .expect("mock app");
    WebviewWindowBuilder::new(&app, "main", Default::default()).build().expect("mock window")
}

fn call(win: &WebviewWindow<tauri::test::MockRuntime>, cmd: &str, args: Value) -> Result<Value, Value> {
    let req = InvokeRequest {
        cmd: cmd.into(),
        callback: CallbackFn(0),
        error: CallbackFn(1),
        // The app's own origin: tauri://localhost, or http://tauri.localhost on Windows (WebView2).
        url: if cfg!(windows) { "http://tauri.localhost" } else { "tauri://localhost" }.parse().unwrap(),
        body: InvokeBody::Json(args),
        headers: Default::default(),
        invoke_key: INVOKE_KEY.to_string(),
    };
    get_ipc_response(win, req).map(|b| b.deserialize::<Value>().unwrap())
}

fn git(dir: &Path, args: &[&str]) {
    let ok = std::process::Command::new("git").current_dir(dir).args(args)
        .env("GIT_CONFIG_GLOBAL", "/dev/null").env("GIT_CONFIG_NOSYSTEM", "1")
        .status().unwrap().success();
    assert!(ok, "git {args:?}");
}

fn demo_repo() -> (TempDir, String) {
    let tmp = TempDir::new().unwrap();
    let d = tmp.path();
    git(d, &["init", "-q", "-b", "main"]);
    git(d, &["config", "user.name", "Tester"]);
    git(d, &["config", "user.email", "t@example.com"]);
    git(d, &["config", "commit.gpgsign", "false"]);
    std::fs::write(d.join("a.txt"), "one\n").unwrap();
    git(d, &["add", "-A"]);
    git(d, &["commit", "-q", "-m", "first"]);
    git(d, &["mv", "a.txt", "b c.txt"]);
    let root = d.to_string_lossy().into_owned();
    (tmp, root)
}

#[test]
fn frontend_payloads_match_rust_commands() {
    let (_tmp, repo) = demo_repo();
    let win = app_window();

    let st = call(&win, "status", json!({ "repo": repo })).expect("status");
    assert_eq!(st["staged"][0]["kind"], "renamed");
    assert_eq!(st["staged"][0]["origPath"], "a.txt");
    assert_eq!(st["head"]["branch"], "main");

    let diff = call(&win, "diff_file", json!({ "repo": repo, "path": "b c.txt", "origPath": "a.txt", "source": "staged" }))
        .expect("diff_file");
    assert_eq!(diff["path"], "b c.txt");

    let log = call(&win, "log", json!({ "repo": repo, "skip": 0, "limit": 50, "all": false })).expect("log");
    assert_eq!(log[0]["subject"], "first");
    assert!(log[0]["authorTime"].as_i64().unwrap() > 0);

    let br = call(&win, "branches", json!({ "repo": repo })).expect("branches");
    assert_eq!(br[0]["name"], "main");

    call(&win, "unstage", json!({ "repo": repo, "paths": ["b c.txt", "a.txt"] })).expect("unstage");
    call(&win, "stage", json!({ "repo": repo, "paths": ["b c.txt", "a.txt"] })).expect("stage");
    let oid = call(&win, "commit", json!({ "repo": repo, "message": "Renommé", "amend": false })).expect("commit");
    assert_eq!(oid.as_str().unwrap().len(), 40);
    assert_eq!(call(&win, "prepared_message", json!({ "repo": repo })).expect("prepared_message"), Value::Null, "no merge or squash going on");

    // Wrong arguments come back as an error object (message)
    let err = call(&win, "diff_file", json!({ "repo": repo, "path": "x", "origPath": null, "source": "bogus" }))
        .expect_err("bad enum");
    assert!(err.to_string().contains("bogus") || err.to_string().contains("variant"), "{err}");
}

/// File view: calls list, read, save and blame exactly as the frontend (api.ts) does, and checks that saving after the disk changed is refused with the sentence the frontend relies on.
#[test]
fn file_view_payloads_round_trip() {
    let (tmp, repo) = demo_repo();
    let win = app_window();
    std::fs::write(tmp.path().join("crlf.txt"), "x\r\ny\r\n").unwrap();
    let files = call(&win, "list_files", json!({ "repo": repo, "rev": null })).expect("list_files");
    assert!(files.as_array().unwrap().iter().any(|f| f["path"] == "crlf.txt" && f["isUntracked"] == true));
    let c = call(&win, "read_file", json!({ "repo": repo, "path": "crlf.txt", "rev": null })).expect("read_file");
    assert_eq!((c["text"].as_str(), c["lineEnding"].as_str(), c["isEditable"].as_bool()), (Some("x\ny\n"), Some("crlf"), Some(true)));
    let save = |hash: &Value| call(&win, "save_file", json!({ "repo": repo, "path": "crlf.txt", "text": "x\nz\n", "expectedHash": hash, "lineEnding": "crlf", "bom": false }));
    let saved = save(&c["hash"]).expect("save_file");
    assert_eq!(std::fs::read(tmp.path().join("crlf.txt")).unwrap(), b"x\r\nz\r\n");
    std::fs::write(tmp.path().join("crlf.txt"), "someone else\r\n").unwrap();
    let refused = save(&saved["hash"]).expect_err("saving over a changed file is refused");
    assert!(refused["message"].as_str().unwrap().starts_with("The file changed on disk"), "the screen matches this sentence (api.ts CHANGED_ON_DISK)");
    // Image preview: the `at` object as images.ts sends it, for each version.
    std::fs::write(tmp.path().join("dot.png"), b"png-bytes").unwrap();
    let img = call(&win, "read_image", json!({ "repo": repo, "path": "dot.png", "at": { "kind": "worktree" } })).expect("read_image");
    assert_eq!((img["mime"].as_str(), img["size"].as_u64(), img["data"].as_str()), (Some("image/png"), Some(9), Some("cG5nLWJ5dGVz")));
    assert!(call(&win, "read_image", json!({ "repo": repo, "path": "dot.png", "at": { "kind": "index" } })).is_err(), "not staged yet");
    assert!(call(&win, "read_image", json!({ "repo": repo, "path": "b c.txt", "at": { "kind": "commit", "rev": "HEAD" } })).is_err(), "not an image type");
    let blame = call(&win, "blame_file", json!({ "repo": repo, "path": "b c.txt", "rev": "HEAD" }));
    assert!(blame.is_err() || blame.unwrap().is_array(), "blame answers with groups or an error, never a panic");
}

/// The JSON the option dialogs send reaches the commands: git may refuse (no remote, no such commit), but not the arguments.
#[test]
fn option_dialog_payloads_reach_rust() {
    let (_tmp, repo) = demo_repo();
    let win = app_window();
    let reaches = |cmd: &str, args: Value| {
        if let Err(e) = call(&win, cmd, args) {
            let text = e.to_string();
            assert!(!text.contains("invalid args") && !text.contains("missing required key"), "{cmd}: {text}");
        }
    };
    let options = json!({ "branch": "main", "remote": "origin", "target": "", "force": false, "tags": false, "track": true });
    reaches("push_branch", json!({ "repo": repo, "options": options }));
    reaches("pull_from", json!({ "repo": repo, "remote": "origin", "branch": "main", "rebase": true, "autostash": true }));
    reaches("merge_branch", json!({ "repo": repo, "name": "nope", "mode": "squash" }));
    let apply = json!({ "recordOrigin": true, "noCommit": true, "firstParent": false });
    reaches("cherry_pick", json!({ "repo": repo, "oid": "abcd1234", "options": apply }));
    reaches("cherry_pick_many", json!({ "repo": repo, "oids": ["abcd1234"], "options": apply }));
    reaches("revert_commit", json!({ "repo": repo, "oid": "abcd1234", "isMerge": false, "noCommit": true }));
    reaches("revert_many", json!({ "repo": repo, "oids": ["abcd1234"], "noCommit": false }));
    reaches("push_tag", json!({ "repo": repo, "remote": "origin", "name": "v1" }));
    reaches("delete_remote_tag", json!({ "repo": repo, "remote": "origin", "name": "v1" }));
    assert_eq!(call(&win, "submodules", json!({ "repo": repo })).unwrap(), json!([]));
    reaches("update_submodules", json!({ "repo": repo, "path": null }));
    reaches("add_submodule", json!({ "repo": repo, "url": "", "path": "libs/x" }));
    reaches("remove_submodule", json!({ "repo": repo, "path": "libs/x" }));
    let missing = call(&win, "missing_repos", json!({ "paths": [repo.clone(), "/nowhere/gone"] })).unwrap();
    assert_eq!(missing, json!(["/nowhere/gone"]), "the demo repo is there, the other isn't");
    reaches("inspect_patch", json!({ "repo": repo, "file": "/nowhere.patch" }));
    reaches("apply_patch", json!({ "repo": repo, "file": "/nowhere.patch", "mode": "index", "threeWay": true }));
    assert_eq!(call(&win, "flow_config", json!({ "repo": repo })).unwrap(), Value::Null);
    let config = json!({ "main": "main", "develop": "develop", "feature": "feature/", "release": "release/", "hotfix": "hotfix/", "versionTag": "v" });
    reaches("flow_init", json!({ "repo": repo, "config": config }));
    reaches("flow_start", json!({ "repo": repo, "kind": "feature", "name": "x", "startAt": null }));
    let finish = json!({ "tagMessage": "", "deleteBranch": true, "noFf": true, "rebase": false });
    reaches("flow_finish", json!({ "repo": repo, "branch": "feature/x", "options": finish }));
}
