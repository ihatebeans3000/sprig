//! Recently opened repositories. Kept in one JSON file in the app settings folder.

use crate::git::GitError;
use std::path::PathBuf;

const MAX_RECENT: usize = 15;
const FILE_NAME: &str = "recent-repos.json";

fn file(dir: &PathBuf) -> PathBuf {
    dir.join(FILE_NAME)
}

pub fn load(dir: &PathBuf) -> Vec<String> {
    std::fs::read_to_string(file(dir))
        .ok()
        .and_then(|s| serde_json::from_str::<Vec<String>>(&s).ok())
        .unwrap_or_default()
}

fn save(dir: &PathBuf, list: &[String]) -> Result<(), GitError> {
    std::fs::create_dir_all(dir)?;
    let json = serde_json::to_string_pretty(list).map_err(|e| GitError::new(e.to_string()))?;
    std::fs::write(file(dir), json)?;
    Ok(())
}

/// Inserts at the front and removes duplicates.
pub fn touch(dir: &PathBuf, root: &str) -> Result<Vec<String>, GitError> {
    let mut list = load(dir);
    list.retain(|p| p != root);
    list.insert(0, root.to_string());
    list.truncate(MAX_RECENT);
    save(dir, &list)?;
    Ok(list)
}

pub fn forget(dir: &PathBuf, root: &str) -> Result<Vec<String>, GitError> {
    let mut list = load(dir);
    list.retain(|p| p != root);
    save(dir, &list)?;
    Ok(list)
}
