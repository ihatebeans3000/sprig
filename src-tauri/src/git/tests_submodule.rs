//! Submodules against real git in temporary repositories (local paths, so file:// is allowed for these tests).
use super::runner::{git, Access};
use super::submodule;
use std::fs;
use std::path::Path;
use std::sync::Once;
use tempfile::TempDir;

static ENV: Once = Once::new();

fn isolate_env() {
    ENV.call_once(|| unsafe {
        std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
        std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
        // git refuses submodules from local paths unless allowed.
        std::env::set_var("GIT_CONFIG_COUNT", "1");
        std::env::set_var("GIT_CONFIG_KEY_0", "protocol.file.allow");
        std::env::set_var("GIT_CONFIG_VALUE_0", "always");
    });
}

fn sh(d: &Path, args: &[&str]) -> String {
    git(d, args, Access::Write).unwrap_or_else(|e| panic!("git {args:?}: {}", e.message)).text()
}

fn repo_with_commit(d: &Path, file: &str) {
    fs::create_dir_all(d).unwrap();
    for a in [&["init", "-q", "-b", "main"][..], &["config", "user.name", "T"], &["config", "user.email", "t@example.com"]] {
        sh(d, a);
    }
    fs::write(d.join(file), "1\n").unwrap();
    sh(d, &["add", "-A"]);
    sh(d, &["commit", "-q", "-m", "first"]);
}

#[test]
fn add_list_update_and_remove() {
    isolate_env();
    let tmp = TempDir::new().unwrap();
    let (lib, app) = (tmp.path().join("lib"), tmp.path().join("app"));
    repo_with_commit(&lib, "lib.txt");
    repo_with_commit(&app, "app.txt");
    submodule::add(&app, lib.to_str().unwrap(), "libs/lib").unwrap();
    sh(&app, &["commit", "-q", "-m", "add lib"]);
    let listed = submodule::list(&app).unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!((listed[0].path.as_str(), listed[0].state.as_str(), listed[0].has_changes), ("libs/lib", "ok", false));
    assert_eq!(listed[0].current.as_deref(), Some(listed[0].recorded.as_str()));
    // Changes inside, then a new commit there: moved.
    fs::write(app.join("libs/lib/lib.txt"), "changed\n").unwrap();
    assert!(submodule::list(&app).unwrap()[0].has_changes);
    sh(&app.join("libs/lib"), &["commit", "-q", "-am", "inside"]);
    assert_eq!(submodule::list(&app).unwrap()[0].state, "moved");
    // A fresh clone has it uninitialized until update.
    sh(tmp.path(), &["clone", "-q", app.to_str().unwrap(), "copy"]);
    let copy = tmp.path().join("copy");
    let before = submodule::list(&copy).unwrap();
    assert_eq!((before[0].state.as_str(), before[0].current.clone()), ("uninitialized", None));
    submodule::update(&copy, Some("libs/lib")).unwrap();
    assert_eq!(submodule::list(&copy).unwrap()[0].state, "ok");
    assert!(copy.join("libs/lib/lib.txt").exists());
    submodule::remove(&copy, "libs/lib").unwrap();
    assert!(submodule::list(&copy).unwrap().is_empty());
    assert!(!copy.join("libs/lib/lib.txt").exists());
    assert!(submodule::update(&copy, Some("../outside")).is_err());
    assert!(submodule::add(&copy, "--upload-pack=x", "x").is_err());
}
