//! Switching with the uncommitted changes thrown away, after a backup of them (Restore discarded changes brings them
//! back). The backup holds every changed file plus the new files git said are in the way.

use crate::backup::{self, Backup};
use crate::git::switch::{self, Target};
use crate::git::{status, GitError, GitResult};
use std::path::Path;

pub fn run(base: &Path, repo: &Path, target: &Target, label: &str, in_the_way: &[String]) -> GitResult<Backup> {
    let st = status::read(repo)?;
    let mut paths: Vec<String> = st.staged.iter().chain(&st.unstaged).map(|f| f.path.clone()).chain(in_the_way.iter().cloned()).collect();
    paths.sort();
    paths.dedup();
    let kept = backup::save(base, repo, &paths, &format!("Before switching to {label}"))?;
    switch::discard_and_switch(repo, target, in_the_way).map_err(|e| {
        GitError::new(format!("{}\nSome of your changes may already be gone; Restore discarded changes has a copy.", e.message))
    })?;
    Ok(kept)
}

#[cfg(test)]
mod tests {
    use super::run;
    use crate::backup;
    use crate::git::runner::{git, Access};
    use crate::git::switch::{self, Target};
    use std::fs;
    use std::path::Path;

    fn sh(d: &Path, args: &[&str]) {
        git(d, args, Access::Write).unwrap_or_else(|e| panic!("git {args:?}: {}", e.message));
    }

    /// main and topic differ in a.txt; topic adds new.txt. Checked out: main.
    fn repo(d: &Path) {
        for a in [&["init", "-q", "-b", "main"][..], &["config", "user.name", "T"], &["config", "user.email", "t@example.com"]] {
            sh(d, a);
        }
        fs::write(d.join("a.txt"), "1\n").unwrap();
        sh(d, &["add", "-A"]);
        sh(d, &["commit", "-q", "-m", "base"]);
        sh(d, &["switch", "-q", "-c", "topic"]);
        fs::write(d.join("a.txt"), "topic\n").unwrap();
        fs::write(d.join("new.txt"), "from topic\n").unwrap();
        sh(d, &["add", "-A"]);
        sh(d, &["commit", "-q", "-m", "topic"]);
        sh(d, &["switch", "-q", "main"]);
    }

    #[test]
    fn the_discarded_changes_come_back_from_the_backup() {
        let tmp = tempfile::TempDir::new().unwrap();
        let (d, base) = (tmp.path().join("r"), tmp.path().join("backups"));
        fs::create_dir_all(&d).unwrap();
        repo(&d);
        fs::write(d.join("a.txt"), "mine\n").unwrap();
        fs::write(d.join("staged.txt"), "staged, new\n").unwrap();
        sh(&d, &["add", "staged.txt"]);
        fs::write(d.join("new.txt"), "mine, in the way\n").unwrap();
        let topic = Target::Branch { name: "topic", remote: false };
        let blocked = switch::switch(&d, &topic).unwrap().blocked.expect("blocked");
        let kept = run(&base, &d, &topic, "topic", &blocked.files).unwrap();
        assert_eq!(fs::read_to_string(d.join("a.txt")).unwrap(), "topic\n", "switched, changes gone");
        backup::restore(&base, &d, &kept.id).unwrap();
        assert_eq!(fs::read_to_string(d.join("a.txt")).unwrap(), "mine\n");
        assert_eq!(fs::read_to_string(d.join("staged.txt")).unwrap(), "staged, new\n");
        assert_eq!(fs::read_to_string(d.join("new.txt")).unwrap(), "mine, in the way\n");
    }
}
