//! Go to definition (⌘+click). Works like GitHub web's "search-based code navigation".
//! 1) git grep narrows to files containing the name as a word.
//! 2) Only those files are parsed with tree-sitter (tree-sitter-tags) to collect "definition" sites with the same name.
//! Matching is by name only, so other definitions with the same name (same-named methods of other classes, etc.) show up too. The frontend shows them as candidates.

use crate::git::files::blob;
use crate::git::runner::{run, Access};
use crate::git::{GitError, GitResult};
use serde::Serialize;
use std::path::Path;
use std::sync::OnceLock;
use tree_sitter_tags::{TagsConfiguration, TagsContext};

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Definition {
    pub path: String,
    /// 1-based.
    pub line: u32,
    /// class, function, method, field, variable, constant, interface, type, module …
    pub kind: String,
    /// That line (trimmed, leading part only).
    pub text: String,
    /// true when outside the repository (pub packages, Flutter/Dart SDK). path is then absolute and opened read-only.
    pub is_external: bool,
    /// Display name: path as-is for repository files, package:flutter/src/… or dart:core/… for outside files.
    pub label: String,
}

/// Parses at most this many candidate files (so very common names don't take too long).
const MAX_FILES: usize = 400;
const MAX_LINE_CHARS: usize = 200;

/// The Kotlin grammar crate has no tags query, so it is defined here.
const KOTLIN_TAGS: &str = r#"
(class_declaration name: (_) @name) @definition.class
(object_declaration name: (_) @name) @definition.class
(function_declaration name: (_) @name) @definition.function
(property_declaration (variable_declaration (identifier) @name)) @definition.variable
(class_parameter (identifier) @name) @definition.variable
(enum_entry (identifier) @name) @definition.constant
"#;

/// The official Dart tags query lacks class fields, so they are added.
const DART_FIELDS: &str = r#"
(declaration (initialized_identifier_list (initialized_identifier name: (identifier) @name))) @definition.field
(declaration (static_final_declaration_list (static_final_declaration name: (identifier) @name))) @definition.field
(declaration (identifier_list (identifier) @name)) @definition.field
(declaration (function_signature name: (identifier) @name)) @definition.method
(declaration (getter_signature name: (identifier) @name)) @definition.method
(declaration (setter_signature name: (identifier) @name)) @definition.method
"#;

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
enum Lang {
    Dart,
    TypeScript,
    Tsx,
    JavaScript,
    Kotlin,
    Swift,
    Java,
    Rust,
    Python,
    Go,
}

fn lang_of(path: &str) -> Option<Lang> {
    let ext = path.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase())?;
    Some(match ext.as_str() {
        "dart" => Lang::Dart,
        "ts" | "mts" | "cts" => Lang::TypeScript,
        "tsx" => Lang::Tsx,
        "js" | "mjs" | "cjs" | "jsx" => Lang::JavaScript,
        "kt" | "kts" => Lang::Kotlin,
        "swift" => Lang::Swift,
        "java" => Lang::Java,
        "rs" => Lang::Rust,
        "py" => Lang::Python,
        "go" => Lang::Go,
        _ => return None,
    })
}

fn build(lang: Lang) -> Result<TagsConfiguration, String> {
    let ts_query = || format!("{}\n{}", tree_sitter_javascript::TAGS_QUERY, tree_sitter_typescript::TAGS_QUERY);
    let made = match lang {
        Lang::Dart => TagsConfiguration::new(tree_sitter_dart::LANGUAGE.into(), &format!("{}\n{}", tree_sitter_dart::TAGS_QUERY, DART_FIELDS), ""),
        Lang::TypeScript => TagsConfiguration::new(tree_sitter_typescript::LANGUAGE_TYPESCRIPT.into(), &ts_query(), ""),
        Lang::Tsx => TagsConfiguration::new(tree_sitter_typescript::LANGUAGE_TSX.into(), &ts_query(), ""),
        Lang::JavaScript => TagsConfiguration::new(tree_sitter_javascript::LANGUAGE.into(), tree_sitter_javascript::TAGS_QUERY, ""),
        Lang::Kotlin => TagsConfiguration::new(tree_sitter_kotlin_ng::LANGUAGE.into(), KOTLIN_TAGS, ""),
        Lang::Swift => TagsConfiguration::new(tree_sitter_swift::LANGUAGE.into(), tree_sitter_swift::TAGS_QUERY, ""),
        Lang::Java => TagsConfiguration::new(tree_sitter_java::LANGUAGE.into(), tree_sitter_java::TAGS_QUERY, ""),
        Lang::Rust => TagsConfiguration::new(tree_sitter_rust::LANGUAGE.into(), tree_sitter_rust::TAGS_QUERY, ""),
        Lang::Python => TagsConfiguration::new(tree_sitter_python::LANGUAGE.into(), tree_sitter_python::TAGS_QUERY, ""),
        Lang::Go => TagsConfiguration::new(tree_sitter_go::LANGUAGE.into(), tree_sitter_go::TAGS_QUERY, ""),
    };
    made.map_err(|e| format!("{lang:?} tags query: {e}"))
}

/// Built once per language (query compilation isn't cheap). Languages that fail to build are skipped.
fn config(lang: Lang) -> Option<&'static TagsConfiguration> {
    static CACHE: [OnceLock<Option<TagsConfiguration>>; 10] = [const { OnceLock::new() }; 10];
    CACHE[lang as usize].get_or_init(|| build(lang).ok()).as_ref()
}

/// Only name-like input (letters, digits, _, $, up to 100 chars). Anything else isn't searched.
fn is_identifier(name: &str) -> bool {
    !name.is_empty() && name.len() <= 100 && name.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '$')
}

/// Supported-language files containing the name as a word (where a definition may be).
fn candidates(repo: &Path, name: &str, rev: Option<&str>) -> GitResult<Vec<String>> {
    let mut args = vec!["grep", "-l", "-z", "-I", "-w", "-F", "--no-color"];
    if rev.is_none() {
        args.push("--untracked");
    }
    args.extend(["-e", name]);
    if let Some(rev) = rev {
        args.push(rev);
    }
    args.push("--");
    let out = run(repo, &args, Access::Read, None, &[0, 1])?;
    let prefix = rev.map(|r| format!("{r}:"));
    Ok(out
        .text()
        .split('\0')
        .filter(|p| !p.is_empty())
        .map(|p| prefix.as_deref().and_then(|x| p.strip_prefix(x)).unwrap_or(p).to_string())
        .filter(|p| lang_of(p).is_some())
        .take(MAX_FILES)
        .collect())
}

fn read_source(repo: &Path, path: &str, rev: Option<&str>) -> Option<Vec<u8>> {
    if Path::new(path).is_absolute() {
        return std::fs::read(path).ok().filter(|b| b.len() as u64 <= crate::workfile::MAX_BYTES);
    }
    match rev {
        Some(rev) => blob(repo, rev, path).ok().and_then(|(_, bytes)| bytes),
        None => {
            let full = repo.join(path);
            let ok = full.metadata().map(|m| m.is_file() && m.len() <= crate::workfile::MAX_BYTES).unwrap_or(false);
            if ok { std::fs::read(full).ok() } else { None }
        }
    }
}

/// Definitions named name in one file.
fn definitions_in(ctx: &mut TagsContext, path: &str, source: &[u8], name: &str) -> Vec<Definition> {
    let Some(cfg) = lang_of(path).and_then(config) else { return Vec::new() };
    let Ok((tags, _)) = ctx.generate_tags(cfg, source, None) else { return Vec::new() };
    tags.filter_map(Result::ok)
        .filter(|t| t.is_definition && source.get(t.name_range.clone()) == Some(name.as_bytes()))
        .map(|t| {
            let line_text = String::from_utf8_lossy(&source[t.line_range.clone()]).trim().chars().take(MAX_LINE_CHARS).collect();
            let is_external = Path::new(path).is_absolute();
            Definition { path: path.to_string(), line: t.span.start.row as u32 + 1, kind: cfg.syntax_type_name(t.syntax_type_id).to_string(), text: line_text, is_external, label: path.to_string() }
        })
        .collect()
}

/// Parses across threads (one TagsContext parser state per thread).
fn scan(repo: &Path, files: &[String], name: &str, rev: Option<&str>) -> Vec<Definition> {
    let threads = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).clamp(1, 8);
    let chunk = files.len().div_ceil(threads).max(1);
    std::thread::scope(|scope| {
        let workers: Vec<_> = files
            .chunks(chunk)
            .map(|part| {
                scope.spawn(move || {
                    let mut ctx = TagsContext::new();
                    part.iter().flat_map(|p| read_source(repo, p, rev).map(|src| definitions_in(&mut ctx, p, &src, name)).unwrap_or_default()).collect::<Vec<_>>()
                })
            })
            .collect();
        workers.into_iter().flat_map(|w| w.join().unwrap_or_default()).collect()
    })
}

fn kind_rank(kind: &str) -> u8 {
    match kind {
        "class" | "interface" | "type" | "module" | "struct" | "enum" | "trait" => 0,
        "function" => 1,
        "method" => 2,
        "constant" | "field" | "property" | "variable" => 3,
        _ => 4,
    }
}

/// Sorts and drops duplicates (same file and line). With a type definition, drops constructors (same-named methods) in the same file
/// (so clicking Color goes straight to class Color, not Color(…) or Color.from(…)).
fn tidy_defs(defs: &mut Vec<Definition>) {
    defs.sort_by(|a, b| (kind_rank(&a.kind), &a.path, a.line).cmp(&(kind_rank(&b.kind), &b.path, b.line)));
    defs.dedup_by(|a, b| a.path == b.path && a.line == b.line);
    let type_files: std::collections::HashSet<String> = defs.iter().filter(|d| kind_rank(&d.kind) == 0).map(|d| d.path.clone()).collect();
    defs.retain(|d| d.kind != "method" || !type_files.contains(&d.path));
}

/// Dart: if not in the repository, searches packages and SDK imported by the from file (and the package itself when inside an outside file).
fn find_outside(repo: &Path, name: &str, from: &str, source: Option<&[u8]>) -> Vec<Definition> {
    if lang_of(from) != Some(Lang::Dart) {
        return Vec::new();
    }
    let Some(cfg) = crate::dart_packages::config_for(repo, Path::new(from)) else { return Vec::new() };
    let text = source.map(String::from_utf8_lossy).unwrap_or_default();
    let from_abs = Some(Path::new(from)).filter(|p| p.is_absolute());
    let dirs = crate::dart_packages::imported_dirs(&cfg, &text, from_abs);
    let as_strings = |v: &[std::path::PathBuf]| -> Vec<String> { v.iter().map(|p| p.to_string_lossy().into_owned()).collect() };
    // Type names come from the index (only files defining that type). Files from imported places first.
    let mut defs = if name.chars().next().is_some_and(char::is_uppercase) {
        let index = crate::dart_packages::type_index(&cfg);
        let mut files = index.files(name).to_vec();
        files.sort_by_key(|f| !dirs.iter().any(|d| f.starts_with(d)));
        files.truncate(50);
        scan(repo, &as_strings(&files), name, None)
    } else {
        Vec::new()
    };
    // Methods, functions, fields (lowercase): parse files containing the word in imported places.
    if defs.is_empty() {
        defs = scan(repo, &as_strings(&crate::dart_packages::files_with_word(&dirs, name, MAX_FILES, false)), name, None);
    }
    // If imported packages (and SDK) have a definition, keep only those (drop same-named classes in other packages).
    let is_imported = |d: &Definition| dirs.iter().any(|dir| Path::new(&d.path).starts_with(dir));
    if defs.iter().any(is_imported) {
        defs.retain(is_imported);
    }
    for d in &mut defs {
        d.label = crate::dart_packages::label_of(&cfg, Path::new(&d.path));
    }
    defs
}

/// Definitions of name. In order 1) the current file (from) 2) the repository 3) (Dart) imported packages and SDK, stopping at the first that has any.
/// Within one place, ordered by kind (class > function > method > field), then path.
pub fn find(repo: &Path, name: &str, rev: Option<&str>, from: Option<&str>, limit: usize) -> GitResult<Vec<Definition>> {
    if !is_identifier(name) {
        return Ok(Vec::new());
    }
    if rev.is_some_and(|r| r.is_empty() || r.starts_with('-')) {
        return Err(GitError::new("That revision name isn't valid."));
    }
    let here_src = from.filter(|f| lang_of(f).is_some()).and_then(|f| read_source(repo, f, rev));
    if let (Some(here), Some(src)) = (from, here_src.as_deref()) {
        let mut local = definitions_in(&mut TagsContext::new(), here, src, name);
        tidy_defs(&mut local);
        if !local.is_empty() {
            if Path::new(here).is_absolute() {
                if let Some(cfg) = crate::dart_packages::config_for(repo, Path::new(here)) { local.iter_mut().for_each(|d| d.label = crate::dart_packages::label_of(&cfg, Path::new(&d.path))); }
            }
            local.truncate(limit);
            return Ok(local);
        }
    }
    let is_outside = from.is_some_and(|f| Path::new(f).is_absolute());
    let mut defs = if is_outside { Vec::new() } else { scan(repo, &candidates(repo, name, rev)?, name, rev) };
    if defs.is_empty() {
        defs = from.map(|f| find_outside(repo, name, f, here_src.as_deref())).unwrap_or_default();
    }
    tidy_defs(&mut defs);
    defs.truncate(limit);
    Ok(defs)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Real repository (manual only, read-only): SPRIG_LIVE_REPO=<repository path> cargo test live_definitions -- --ignored --nocapture
    #[test]
    #[ignore]
    fn live_definitions() {
        let repo = std::path::PathBuf::from(std::env::var("SPRIG_LIVE_REPO").expect("SPRIG_LIVE_REPO"));
        for name in ["RcSessionBloc", "PnsRendezvousSelector", "build", "dispose", "initState"] {
            let started = std::time::Instant::now();
            let found = find(&repo, name, None, None, 100).unwrap();
            let kinds: Vec<&str> = found.iter().take(3).map(|d| d.kind.as_str()).collect();
            println!("LIVE {name}: {} definitions in {} ms, first kinds {kinds:?}", found.len(), started.elapsed().as_millis());
        }
    }

    /// Probe one name (manual only, read-only): the results, and whether the definition file parses without syntax errors.
    /// SPRIG_LIVE_REPO=… SPRIG_PROBE=name SPRIG_PROBE_FROM=using_file SPRIG_PROBE_FILE=defining_file cargo test live_probe -- --ignored --nocapture
    #[test]
    #[ignore]
    fn live_probe() {
        let repo = std::path::PathBuf::from(std::env::var("SPRIG_LIVE_REPO").expect("SPRIG_LIVE_REPO"));
        let name = std::env::var("SPRIG_PROBE").expect("SPRIG_PROBE");
        let from = std::env::var("SPRIG_PROBE_FROM").ok();
        let found = find(&repo, &name, None, from.as_deref(), 100).unwrap();
        println!("PROBE found {}: {:?}", found.len(), found.iter().map(|d| format!("{} {}:{}", d.kind, d.label, d.line)).collect::<Vec<_>>());
        if let Ok(file) = std::env::var("SPRIG_PROBE_FILE") {
            let src = std::fs::read(repo.join(&file)).unwrap();
            let mut parser = tree_sitter::Parser::new();
            parser.set_language(&tree_sitter_dart::LANGUAGE.into()).unwrap();
            let tree = parser.parse(&src, None).unwrap();
            let mut errors = Vec::new();
            let mut cursor = tree.walk();
            let mut stack = vec![tree.root_node()];
            while let Some(node) = stack.pop() {
                if node.is_error() || node.is_missing() { errors.push(format!("{} at line {}", node.kind(), node.start_position().row + 1)); }
                for i in 0..node.child_count() { if let Some(c) = node.child(i) { stack.push(c); } }
            }
            let _ = &mut cursor;
            println!("PROBE parse errors in {file}: {} {:?}", errors.len(), errors.iter().take(8).collect::<Vec<_>>());
            let defs = definitions_in(&mut TagsContext::new(), &file, &src, &name);
            println!("PROBE definitions of {name} in that file: {:?}", defs.iter().map(|d| (d.kind.clone(), d.line)).collect::<Vec<_>>());
        }
    }

    /// Time per click (manual only, read-only): before and after building the index.
    #[test]
    #[ignore]
    fn live_latency() {
        let repo = std::path::PathBuf::from(std::env::var("SPRIG_LIVE_REPO").expect("SPRIG_LIVE_REPO"));
        let from = "apps/host/lib/widgets/digit_keyboard.dart";
        for round in ["first", "again"] {
            for name in ["Container", "Widget", "BuildContext", "Color", "EdgeInsets", "toInt", "copyWith", "RcSessionBloc"] {
                let started = std::time::Instant::now();
                let found = find(&repo, name, None, Some(from), 100).unwrap();
                println!("LAT {round} {name}: {} in {} ms, first: {}", found.len(), started.elapsed().as_millis(), found.first().map(|d| format!("{} {}", d.kind, d.label)).unwrap_or_default());
                if round == "again" && (name == "Color" || name == "EdgeInsets" || name == "Container") { for d in &found { println!("    {} {}:{} {}", d.kind, d.label, d.line, d.text); } }
            }
        }
    }

    /// Measures the hit rate on a real repository (manual only, read-only).
    /// SPRIG_LIVE_REPO=<repository path> SPRIG_EVAL_FILES=a.dart,b.dart cargo test live_eval -- --ignored --nocapture
    /// Picks the names used in each file (capitalized words, words before '('), looks them up and prints "EVAL name count".
    #[test]
    #[ignore]
    fn live_eval() {
        let repo = std::path::PathBuf::from(std::env::var("SPRIG_LIVE_REPO").expect("SPRIG_LIVE_REPO"));
        let files = std::env::var("SPRIG_EVAL_FILES").expect("SPRIG_EVAL_FILES");
        const SKIP: &[&str] = &["if", "for", "while", "switch", "return", "catch", "super", "this", "assert", "print", "setState", "Future", "String", "int", "bool", "double", "List", "Map", "Set", "dynamic", "void", "Object", "Null"];
        for file in files.split(',') {
            let src = std::fs::read_to_string(repo.join(file)).unwrap();
            let mut names = std::collections::BTreeSet::new();
            let chars: Vec<char> = src.chars().collect();
            let mut i = 0;
            while i < chars.len() {
                if chars[i].is_alphabetic() || chars[i] == '_' {
                    let start = i;
                    while i < chars.len() && (chars[i].is_alphanumeric() || chars[i] == '_') { i += 1; }
                    let word: String = chars[start..i].iter().collect();
                    let called = chars.get(i) == Some(&'(');
                    if (word.chars().next().unwrap().is_uppercase() || called) && word.len() > 2 && !SKIP.contains(&word.as_str()) { names.insert(word); }
                } else { i += 1; }
            }
            for name in names {
                let found = find(&repo, &name, None, Some(file), 100).unwrap();
                println!("EVAL\t{file}\t{name}\t{}", found.len());
            }
        }
    }

    #[test]
    fn every_language_query_compiles() {
        for lang in [Lang::Dart, Lang::TypeScript, Lang::Tsx, Lang::JavaScript, Lang::Kotlin, Lang::Swift, Lang::Java, Lang::Rust, Lang::Python, Lang::Go] {
            assert!(build(lang).is_ok(), "{lang:?}: {:?}", build(lang).err());
        }
    }

    fn defs(path: &str, src: &str, name: &str) -> Vec<(String, u32)> {
        definitions_in(&mut TagsContext::new(), path, src.as_bytes(), name).into_iter().map(|d| (d.kind, d.line)).collect()
    }

    #[test]
    fn finds_definitions_not_uses() {
        let dart = "class QueueStore {\n  QueueStore(this._db);\n  final Database _db;\n  void push() { _db.insert(); }\n}\nfinal store = QueueStore(db);\n";
        assert_eq!(defs("a.dart", dart, "QueueStore"), vec![("class".into(), 1), ("method".into(), 2)], "the call on line 6 is a use");
        let mut both = definitions_in(&mut TagsContext::new(), "a.dart", dart.as_bytes(), "QueueStore");
        tidy_defs(&mut both);
        assert_eq!(both.len(), 1, "the constructor next to its class is dropped, so the class opens directly");
        assert_eq!(defs("a.dart", dart, "_db"), vec![("field".into(), 3)]);
        let kt = "class Foo(val bar: Int) {\n  fun run() = bar\n}\n";
        assert_eq!(defs("a.kt", kt, "bar"), vec![("variable".into(), 1)]);
        let ts = "export function useThing() {}\nclass A { method() { useThing(); } }\n";
        assert_eq!(defs("a.tsx", ts, "useThing"), vec![("function".into(), 1)]);
        assert!(defs("a.txt", "class X {}", "X").is_empty(), "unknown languages are skipped");
    }
}
