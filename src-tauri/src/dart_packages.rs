//! Where a Dart project's outside sources live (pub packages, Flutter SDK, Dart SDK). Used when go to definition goes outside the repository.
//! Locations come from pub's `.dart_tool/package_config.json` (searched upward from the file to the repository root).
//! Only follows one file's imports (`package:x/…`, `dart:y`) to narrow where to look. `dart:core` is always included.

use crate::file_uri::uri_to_path;
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

pub struct PackageConfig {
    /// The package_config.json that was read (identifies the index).
    pub source: PathBuf,
    /// Package name → lib folder (real path).
    pub packages: HashMap<String, PathBuf>,
    /// The Dart SDK's lib (dart:core etc.) and the Flutter engine's dart:ui.
    pub dart_lib: Option<PathBuf>,
    pub dart_ui: Option<PathBuf>,
}

fn read_config(file: &Path) -> Option<PackageConfig> {
    let v: Value = serde_json::from_slice(&std::fs::read(file).ok()?).ok()?;
    let base = file.parent()?;
    let mut packages = HashMap::new();
    for p in v["packages"].as_array()? {
        let (Some(name), Some(root)) = (p["name"].as_str(), p["rootUri"].as_str().and_then(|u| uri_to_path(u, base))) else { continue };
        let lib = root.join(p["packageUri"].as_str().unwrap_or("lib/"));
        if let Ok(real) = lib.canonicalize() {
            packages.insert(name.to_string(), real);
        }
    }
    let flutter = v["flutterRoot"].as_str().and_then(|u| uri_to_path(u, base));
    let dart_lib = flutter.as_ref().map(|f| f.join("bin/cache/dart-sdk/lib")).and_then(|p| p.canonicalize().ok());
    let dart_ui = packages.get("sky_engine").map(|p| p.join("ui")).filter(|p| p.is_dir());
    Some(PackageConfig { source: file.to_path_buf(), packages, dart_lib, dart_ui })
}

/// Searches upward from from (repository-relative path, or absolute path of an outside file) for package_config.json. Up to the repository root.
pub fn config_for(repo: &Path, from: &Path) -> Option<PackageConfig> {
    if from.is_absolute() {
        return config_owning(repo, from);
    }
    let mut dir = repo.join(from).parent()?.to_path_buf();
    loop {
        let file = dir.join(".dart_tool/package_config.json");
        if file.is_file() {
            return read_config(&file);
        }
        if dir == repo || !dir.pop() || !dir.starts_with(repo) {
            return None;
        }
    }
}

/// The package_config covering an outside file (absolute path): the repository root's, then those of folders up to two levels below (like apps/host).
fn config_owning(repo: &Path, file: &Path) -> Option<PackageConfig> {
    let mut places = vec![repo.to_path_buf()];
    for top in std::fs::read_dir(repo).ok()?.flatten().map(|e| e.path()).filter(|p| p.is_dir() && !p.ends_with(".git")) {
        places.push(top.clone());
        places.extend(std::fs::read_dir(&top).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.is_dir()));
    }
    places.into_iter().filter_map(|dir| read_config(&dir.join(".dart_tool/package_config.json"))).find(|cfg| is_allowed(cfg, file))
}

/// Which package an outside file belongs to (to follow relative imports inside that package).
fn package_of<'a>(cfg: &'a PackageConfig, file: &Path) -> Option<&'a PathBuf> {
    cfg.packages.values().filter(|lib| file.starts_with(lib)).max_by_key(|lib| lib.as_os_str().len())
}

/// Outside folders this source's imports and exports point to. Always dart:core, plus the package itself for an outside file.
pub fn imported_dirs(cfg: &PackageConfig, source: &str, file: Option<&Path>) -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    let mut push = |p: Option<PathBuf>| {
        if let Some(p) = p.filter(|p| !dirs.contains(p)) {
            dirs.push(p);
        }
    };
    if let Some(own) = file.and_then(|f| package_of(cfg, f)) {
        push(Some(own.clone()));
    }
    for line in source.lines().map(str::trim).filter(|l| l.starts_with("import ") || l.starts_with("export ")) {
        let Some(uri) = line.split(['\'', '"']).nth(1) else { continue };
        if let Some(rest) = uri.strip_prefix("package:") {
            push(rest.split('/').next().and_then(|name| cfg.packages.get(name)).cloned());
        } else if let Some(lib) = uri.strip_prefix("dart:") {
            push(if lib == "ui" { cfg.dart_ui.clone() } else { cfg.dart_lib.as_ref().map(|d| d.join(lib)) });
        }
    }
    // Always dart:ui re-exported by Flutter (Color, VoidCallback…) and commonly used SDK libraries.
    for lib in ["core", "async", "collection"] {
        push(cfg.dart_lib.as_ref().map(|d| d.join(lib)));
    }
    push(cfg.dart_ui.clone());
    dirs
}

/// Every package and SDK this project uses.
pub fn all_dirs(cfg: &PackageConfig) -> Vec<PathBuf> {
    cfg.packages.values().cloned().chain(cfg.dart_lib.clone()).collect()
}

/// Type name in outside sources → files defining that type. Package sources don't change, so built once per package_config.
pub struct TypeIndex {
    by_name: HashMap<String, Vec<PathBuf>>,
}

impl TypeIndex {
    pub fn files(&self, name: &str) -> &[PathBuf] {
        self.by_name.get(name).map(Vec::as_slice).unwrap_or(&[])
    }
}

/// Names after class, mixin, enum, typedef, extension (and mixin class, extension type).
fn declared_types(source: &[u8]) -> Vec<String> {
    let mut out = Vec::new();
    let mut words = source.split(|b| !is_ident(*b)).filter(|w| !w.is_empty()).peekable();
    while let Some(word) = words.next() {
        if !matches!(word, b"class" | b"mixin" | b"enum" | b"typedef" | b"extension") {
            continue;
        }
        let mut next = words.peek().copied();
        if matches!(next, Some(b"class") | Some(b"type")) {
            words.next();
            next = words.peek().copied();
        }
        if let Some(name) = next.filter(|n| n[0].is_ascii_uppercase()) {
            out.push(String::from_utf8_lossy(name).into_owned());
        }
    }
    out
}

fn build_index(cfg: &PackageConfig) -> TypeIndex {
    let mut by_name: HashMap<String, Vec<PathBuf>> = HashMap::new();
    let dirs: Vec<PathBuf> = all_dirs(cfg).into_iter().chain(cfg.dart_ui.clone()).collect();
    for path in dart_files(&dirs) {
        let Ok(bytes) = std::fs::read(&path) else { continue };
        for name in declared_types(&bytes) {
            let files = by_name.entry(name).or_default();
            if files.last() != Some(&path) {
                files.push(path.clone());
            }
        }
    }
    TypeIndex { by_name }
}

/// The index (built now if missing. The first build can take a few seconds, so it is prebuilt when the file view opens).
pub fn type_index(cfg: &PackageConfig) -> Arc<TypeIndex> {
    static INDEXES: OnceLock<Mutex<HashMap<PathBuf, Arc<TypeIndex>>>> = OnceLock::new();
    let all = INDEXES.get_or_init(Default::default);
    if let Some(found) = all.lock().ok().and_then(|m| m.get(&cfg.source).cloned()) {
        return found;
    }
    let built = Arc::new(build_index(cfg));
    if let Ok(mut m) = all.lock() {
        m.insert(cfg.source.clone(), built.clone());
    }
    built
}

/// Where outside files may be read (this project's packages and the Dart SDK). Checked by real path.
pub fn is_allowed(cfg: &PackageConfig, file: &Path) -> bool {
    let Ok(real) = file.canonicalize() else { return false };
    cfg.packages.values().chain(cfg.dart_lib.iter()).chain(cfg.dart_ui.iter()).any(|root| real.starts_with(root))
}

/// Display name: package:flutter/src/widgets/basic.dart, dart:core/duration.dart.
pub fn label_of(cfg: &PackageConfig, file: &Path) -> String {
    let rel = |root: &Path| file.strip_prefix(root).ok().map(|r| r.to_string_lossy().replace('\\', "/"));
    if let Some((name, lib)) = cfg.packages.iter().filter(|(_, lib)| file.starts_with(lib)).max_by_key(|(_, lib)| lib.as_os_str().len()) {
        if let Some(r) = rel(lib) {
            return format!("package:{name}/{r}");
        }
    }
    if let Some(r) = cfg.dart_lib.as_deref().and_then(rel) {
        return format!("dart:{r}");
    }
    file.to_string_lossy().into_owned()
}

/// Looks like a line defining a type name (capitalized): class, mixin, enum, typedef or extension followed by that name.
fn declares_type(source: &[u8], name: &str) -> bool {
    ["class ", "mixin ", "enum ", "typedef ", "extension ", "extension type "].iter().any(|kw| contains_word(source, format!("{kw}{name}").as_bytes()))
}

/// .dart files under dirs (at most 60,000 files, up to 2MB each).
fn dart_files(dirs: &[PathBuf]) -> Vec<PathBuf> {
    let (mut out, mut stack) = (Vec::new(), dirs.to_vec());
    while let Some(dir) = stack.pop() {
        for entry in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
            let path = entry.path();
            if entry.file_type().is_ok_and(|k| k.is_dir()) {
                stack.push(path);
            } else if path.extension().is_some_and(|e| e == "dart") && entry.metadata().is_ok_and(|m| m.len() < 2_000_000) && out.len() < 60_000 {
                out.push(path);
            }
        }
    }
    out
}

/// .dart files under dirs containing name as a word (at most limit).
/// For type names, files with a defining line like "class Name" come first (common types appear in hundreds of files).
/// With only_declaring, only those files.
pub fn files_with_word(dirs: &[PathBuf], name: &str, limit: usize, only_declaring: bool) -> Vec<PathBuf> {
    let is_type = name.chars().next().is_some_and(char::is_uppercase);
    let (mut strong, mut weak) = (Vec::new(), Vec::new());
    for path in dart_files(dirs) {
        let Ok(bytes) = std::fs::read(&path) else { continue };
        if !contains_word(&bytes, name.as_bytes()) {
            continue;
        }
        if is_type && declares_type(&bytes, name) {
            strong.push(path);
        } else if !only_declaring && weak.len() < limit {
            weak.push(path);
        }
    }
    if strong.is_empty() { weak } else { strong.into_iter().take(limit).collect() }
}

fn is_ident(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_' || b == b'$'
}

fn contains_word(hay: &[u8], word: &[u8]) -> bool {
    if word.is_empty() || hay.len() < word.len() {
        return false;
    }
    hay.windows(word.len()).enumerate().any(|(i, w)| {
        w == word && (i == 0 || !is_ident(hay[i - 1])) && hay.get(i + word.len()).is_none_or(|&b| !is_ident(b))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn follows_imports_to_package_folders() {
        let tmp = tempfile::TempDir::new().unwrap();
        // Real path, without Windows' \\?\ prefix (package_config.json never has it).
        let real = tmp.path().canonicalize().unwrap().to_string_lossy().into_owned();
        let root = PathBuf::from(real.strip_prefix(r"\\?\").unwrap_or(&real));
        // file:///C:/x on Windows, file:///x elsewhere
        let uri = |p: PathBuf| format!("file://{}{}", if cfg!(windows) { "/" } else { "" }, p.to_string_lossy().replace('\\', "/"));
        let dep = root.join("cache/dio-1.0/lib");
        let sdk = root.join("flutter/bin/cache/dart-sdk/lib/core");
        std::fs::create_dir_all(&dep).unwrap();
        std::fs::create_dir_all(&sdk).unwrap();
        std::fs::create_dir_all(root.join("app/.dart_tool")).unwrap();
        std::fs::write(dep.join("dio.dart"), "class Dio {}\nclass Other {}\n").unwrap();
        let config = format!(
            r#"{{"configVersion":2,"flutterRoot":"{}","packages":[{{"name":"dio","rootUri":"{}","packageUri":"lib/"}}]}}"#,
            uri(root.join("flutter")), uri(root.join("cache/dio-1.0"))
        );
        std::fs::write(root.join("app/.dart_tool/package_config.json"), config).unwrap();
        let cfg = config_for(&root.join("app"), Path::new("lib/main.dart")).expect("config");
        let dirs = imported_dirs(&cfg, "import 'package:dio/dio.dart';\nimport 'dart:async';\n", None);
        // The config keeps real paths (with the \\?\ prefix on Windows), so compare with those.
        let (dep, sdk) = (dep.canonicalize().unwrap(), sdk.canonicalize().unwrap());
        assert!(dirs.contains(&dep) && dirs.contains(&sdk), "{dirs:?}");
        assert_eq!(files_with_word(&dirs, "Dio", 10, false), vec![dep.join("dio.dart")]);
        assert!(files_with_word(&dirs, "Di", 10, false).is_empty(), "whole words only");
        assert_eq!(label_of(&cfg, &dep.join("dio.dart")), "package:dio/dio.dart");
        assert!(is_allowed(&cfg, &dep.join("dio.dart")) && !is_allowed(&cfg, &root.join("app/.dart_tool/package_config.json")));
    }
}
