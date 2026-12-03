//! Removing a submodule after a backup of the uncommitted files inside it (Restore discarded changes brings them back).
//! Its commits are safe without one: the clone under .git/modules stays.

use crate::backup::{self, Backup};
use crate::git::{submodule, GitResult};
use std::path::Path;

/// None when nothing inside had uncommitted changes, so there was nothing to keep.
pub fn run(base: &Path, repo: &Path, path: &str) -> GitResult<Option<Backup>> {
    let files = submodule::changed_files(repo, path)?;
    let kept = if files.is_empty() { None } else { Some(backup::save(base, repo, &files, &format!("Before removing submodule {path}"))?) };
    submodule::remove(repo, path)?;
    Ok(kept)
}

#[cfg(test)]
mod tests {
    use super::run;
    use crate::backup;
    use crate::git::runner::{git, Access};
    use std::fs;
    use std::path::Path;
    use std::sync::Once;
    use tempfile::TempDir;

    static ENV: Once = Once::new();

    fn sh(d: &Path, args: &[&str]) {
        git(d, args, Access::Write).unwrap_or_else(|e| panic!("git {args:?}: {}", e.message));
    }

    fn repo_with_commit(d: &Path, file: &str) {
        ENV.call_once(|| unsafe {
            std::env::set_var("GIT_CONFIG_GLOBAL", "/dev/null");
            std::env::set_var("GIT_CONFIG_NOSYSTEM", "1");
        });
        fs::create_dir_all(d).unwrap();
        for a in [&["init", "-q", "-b", "main"][..], &["config", "user.name", "T"], &["config", "user.email", "t@example.com"]] {
            sh(d, a);
        }
        fs::write(d.join(file), "1\n").unwrap();
        sh(d, &["add", "-A"]);
        sh(d, &["commit", "-q", "-m", "first"]);
    }

    #[test]
    fn keeps_the_uncommitted_files_inside_then_restores_them() {
        let tmp = TempDir::new().unwrap();
        let (lib, app, base) = (tmp.path().join("lib"), tmp.path().join("app"), tmp.path().join("config"));
        repo_with_commit(&lib, "lib.txt");
        repo_with_commit(&app, "app.txt");
        sh(&app, &["-c", "protocol.file.allow=always", "submodule", "add", "-q", lib.to_str().unwrap(), "libs/lib"]);
        sh(&app, &["commit", "-q", "-m", "add lib"]);
        assert_eq!(run(&base, &app, "libs/lib").unwrap(), None, "nothing to keep in a clean submodule");
        sh(&app, &["reset", "-q", "--hard"]);
        sh(&app, &["submodule", "update", "-q", "--init"]);
        fs::write(app.join("libs/lib/lib.txt"), "changed\n").unwrap();
        fs::create_dir_all(app.join("libs/lib/notes")).unwrap();
        fs::write(app.join("libs/lib/notes/todo.txt"), "new\n").unwrap();
        let kept = run(&base, &app, "libs/lib").unwrap().expect("a backup");
        let mut paths: Vec<&str> = kept.files.iter().map(|f| f.path.as_str()).collect();
        paths.sort();
        assert_eq!(paths, ["libs/lib/lib.txt", "libs/lib/notes/todo.txt"]);
        assert!(!app.join("libs/lib/lib.txt").exists(), "removed");
        backup::restore(&base, &app, &kept.id).unwrap();
        assert_eq!(fs::read_to_string(app.join("libs/lib/lib.txt")).unwrap(), "changed\n");
        assert_eq!(fs::read_to_string(app.join("libs/lib/notes/todo.txt")).unwrap(), "new\n");
    }
}
