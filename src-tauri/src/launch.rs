//! Opening the repository in the developer apps installed here (editors, IDEs, terminals). macOS: apps are looked up by
//! bundle name in the usual folders, opened with `open -a`, and their icons are read from the bundle (converted to PNG
//! once with sips and kept in the cache). Other systems list none for now.

use crate::git::{GitError, GitResult};
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Launcher {
    pub id: String,
    pub name: String,
    /// What it is: editor, ide or terminal.
    pub kind: String,
    /// The app's icon as a PNG data URL, when one could be read.
    pub icon: Option<String>,
}

/// id, shown name, kind, bundle names to look for (the first found wins).
const KNOWN: &[(&str, &str, &str, &[&str])] = &[
    ("vscode", "VS Code", "editor", &["Visual Studio Code.app"]),
    ("cursor", "Cursor", "editor", &["Cursor.app"]),
    ("zed", "Zed", "editor", &["Zed.app"]),
    ("sublime", "Sublime Text", "editor", &["Sublime Text.app"]),
    ("android-studio", "Android Studio", "ide", &["Android Studio.app", "Android Studio Preview.app"]),
    ("intellij", "IntelliJ IDEA", "ide", &["IntelliJ IDEA.app", "IntelliJ IDEA CE.app", "IntelliJ IDEA Ultimate.app"]),
    ("webstorm", "WebStorm", "ide", &["WebStorm.app"]),
    ("xcode", "Xcode", "ide", &["Xcode.app"]),
    ("iterm", "iTerm", "terminal", &["iTerm.app"]),
    ("ghostty", "Ghostty", "terminal", &["Ghostty.app"]),
    ("warp", "Warp", "terminal", &["Warp.app"]),
    ("terminal", "Terminal", "terminal", &["Terminal.app"]),
];

fn search_dirs(home: &Path) -> Vec<PathBuf> {
    vec![
        PathBuf::from("/Applications"),
        home.join("Applications"),
        PathBuf::from("/Applications/Utilities"),
        PathBuf::from("/System/Applications/Utilities"),
    ]
}

/// The installed ones, in the order above, with the app bundle each was found at.
fn installed(home: &Path) -> Vec<(&'static str, &'static str, &'static str, PathBuf)> {
    if !cfg!(target_os = "macos") {
        return Vec::new();
    }
    let dirs = search_dirs(home);
    KNOWN.iter().filter_map(|(id, name, kind, bundles)| {
        let found = bundles.iter().flat_map(|b| dirs.iter().map(move |d| d.join(b))).find(|p| p.join("Contents/Info.plist").is_file())?;
        Some((*id, *name, *kind, found))
    }).collect()
}

pub fn list(home: &Path, cache: &Path) -> Vec<Launcher> {
    installed(home).into_iter().map(|(id, name, kind, app)| Launcher {
        id: id.into(), name: name.into(), kind: kind.into(), icon: icon_png(&app, cache, id),
    }).collect()
}

/// Opens the folder in the app (`open -a`). Terminals open a window there.
pub fn open(home: &Path, id: &str, folder: &Path) -> GitResult<()> {
    let app = installed(home).into_iter().find(|(i, ..)| *i == id).map(|(.., p)| p)
        .ok_or_else(|| GitError::new("That app isn't installed here."))?;
    if !folder.is_dir() {
        return Err(GitError::new(format!("{} isn't a folder.", folder.display())));
    }
    std::process::Command::new("/usr/bin/open").arg("-a").arg(&app).arg(folder).spawn()
        .map(|_| ()).map_err(|e| GitError::new(format!("Couldn't open {}: {e}", app.display())))
}

/// The bundle's .icns (Info.plist CFBundleIconFile) as a 64px PNG data URL, converted once and cached by app and date.
fn icon_png(app: &Path, cache: &Path, id: &str) -> Option<String> {
    use base64::Engine;
    let plist = app.join("Contents/Info.plist");
    let stamp = std::fs::metadata(&plist).ok()?.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs();
    let png = cache.join(format!("{id}-{stamp}.png"));
    if !png.is_file() {
        let icns = icns_of(app, &plist)?;
        std::fs::create_dir_all(cache).ok()?;
        let ok = std::process::Command::new("/usr/bin/sips").args(["-s", "format", "png", "-Z", "64"]).arg(&icns).arg("--out").arg(&png)
            .stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status().ok()?.success();
        if !ok {
            return None;
        }
    }
    let bytes = std::fs::read(&png).ok()?;
    Some(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

fn icns_of(app: &Path, plist: &Path) -> Option<PathBuf> {
    let out = std::process::Command::new("/usr/bin/plutil").args(["-extract", "CFBundleIconFile", "raw", "-o", "-"]).arg(plist).output().ok()?;
    let name = String::from_utf8(out.stdout).ok()?.trim().to_string();
    if !out.status.success() || name.is_empty() {
        return None;
    }
    let file = if name.ends_with(".icns") { name } else { format!("{name}.icns") };
    Some(app.join("Contents/Resources").join(file)).filter(|p| p.is_file())
}

#[cfg(test)]
mod tests {
    use super::{list, open};

    #[test]
    fn lists_only_installed_apps_and_refuses_unknown_ones() {
        let tmp = tempfile::TempDir::new().unwrap();
        let home = tmp.path().join("home");
        // A fake app in ~/Applications with no icon: listed, without an icon.
        let app = home.join("Applications/Zed.app/Contents");
        std::fs::create_dir_all(&app).unwrap();
        std::fs::write(app.join("Info.plist"), "<?xml version=\"1.0\"?><plist version=\"1.0\"><dict></dict></plist>").unwrap();
        let found = list(&home, &tmp.path().join("cache"));
        if cfg!(target_os = "macos") {
            let zed = found.iter().find(|l| l.id == "zed").expect("the fake Zed");
            assert_eq!((zed.kind.as_str(), zed.icon.clone()), ("editor", None));
        } else {
            assert!(found.is_empty());
        }
        assert!(open(&home, "no-such-app", tmp.path()).is_err());
    }
}
