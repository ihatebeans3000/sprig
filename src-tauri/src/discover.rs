//! "Projects" list for the search box: finds git repositories directly under dev folders and the parent folders of recent repositories.
//! Looks one level deep only, and never touches macOS protected folders (Desktop, Documents, etc.) so no permission prompt appears.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

const DEV_DIRS: &[&str] = &["dev", "Developer", "Projects", "projects", "work", "src", "code", "repos", "git", "workspace"];
const SKIP: &[&str] = &[
    "Desktop", "Documents", "Downloads", "Library", "Pictures", "Movies", "Music", "Public", "Applications",
    "AppData", "OneDrive", "node_modules", "target", "build", "dist",
];
const LIMIT: usize = 300;

fn is_repo(dir: &Path) -> bool {
    dir.join(".git").exists()
}

fn should_skip(name: &str) -> bool {
    name.starts_with('.') || SKIP.contains(&name)
}

/// Folders directly under dir that are repositories.
fn scan(dir: &Path, found: &mut BTreeSet<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        if found.len() >= LIMIT {
            return;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = entry.path();
        if !should_skip(&name) && entry.file_type().is_ok_and(|t| t.is_dir()) && is_repo(&path) {
            found.insert(path);
        }
    }
}

/// Where to look: dev folders under home, parent folders of recent repositories (home itself is scanned skipping protected folders).
fn roots(home: &Path, recent: &[String]) -> BTreeSet<PathBuf> {
    let mut roots: BTreeSet<PathBuf> = DEV_DIRS.iter().map(|d| home.join(d)).filter(|p| p.is_dir()).collect();
    for repo in recent {
        if let Some(parent) = Path::new(repo).parent() {
            roots.insert(parent.to_path_buf());
        }
    }
    roots
}

pub fn find_repos(home: &Path, recent: &[String]) -> Vec<String> {
    let mut found = BTreeSet::new();
    for root in roots(home, recent) {
        scan(&root, &mut found);
    }
    // Windows: one separator, as git writes repository roots (C:/dev/app), so the same repo isn't listed twice.
    found.into_iter().map(|p| if cfg!(windows) { p.to_string_lossy().replace('\\', "/") } else { p.to_string_lossy().into_owned() }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_repos_one_level_down_and_skips_protected_folders() {
        let home = tempfile::tempdir().unwrap();
        let dev = home.path().join("dev");
        std::fs::create_dir_all(dev.join("app/.git")).unwrap();
        std::fs::create_dir_all(dev.join("notes")).unwrap();
        std::fs::create_dir_all(home.path().join("Documents/secret/.git")).unwrap();
        std::fs::create_dir_all(home.path().join("work-trees/feature")).unwrap();
        std::fs::write(home.path().join("work-trees/feature/.git"), "gitdir: /x").unwrap();
        let recent = vec![home.path().join("work-trees/main").to_string_lossy().into_owned()];
        let found = find_repos(home.path(), &recent);
        assert!(found.iter().any(|p| p.ends_with("dev/app")));
        assert!(found.iter().any(|p| p.ends_with("work-trees/feature")), "linked worktree (.git file) counts: {found:?}");
        assert!(!found.iter().any(|p| p.contains("notes") || p.contains("Documents")));
    }
}
