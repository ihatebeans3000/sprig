use super::*;

fn mac_without_git() -> Probe {
    Probe { on_path: Some(PathBuf::from(APPLE_STUB)), bundled: Some(PathBuf::from("/App/Resources/git")), ..Probe::default() }
}

#[test]
fn a_set_path_wins_over_everything() {
    let p = Probe { configured: " /opt/git/bin/git ".into(), env: Some("/env/git".into()), use_bundled: true, ..mac_without_git() };
    assert_eq!(choose(&p), Choice { source: Source::Settings, program: PathBuf::from("/opt/git/bin/git") });
}

#[test]
fn sprig_git_comes_next() {
    let p = Probe { env: Some("/env/git".into()), ..mac_without_git() };
    assert_eq!(choose(&p).source, Source::Env);
}

#[test]
fn path_git_is_used_as_before_when_it_is_real() {
    let p = Probe { on_path: Some(PathBuf::from("/usr/local/bin/git")), use_bundled: true, ..mac_without_git() };
    assert_eq!(choose(&p), Choice { source: Source::Path, program: PathBuf::from("/usr/local/bin/git") });
    let tools = Probe { apple_tools: true, use_bundled: true, ..mac_without_git() };
    assert_eq!(choose(&tools), Choice { source: Source::Path, program: PathBuf::from(APPLE_STUB) });
}

#[cfg(target_os = "macos")]
#[test]
fn the_apple_stub_alone_is_not_git() {
    assert_eq!(choose(&mac_without_git()).source, Source::None);
    let brew = Probe { homebrew: Some(PathBuf::from("/opt/homebrew/bin/git")), use_bundled: true, ..mac_without_git() };
    assert_eq!(choose(&brew).source, Source::Homebrew);
}

#[cfg(target_os = "macos")]
#[test]
fn the_included_git_only_after_the_user_said_so() {
    let agreed = Probe { use_bundled: true, ..mac_without_git() };
    assert_eq!(choose(&agreed), Choice { source: Source::Bundled, program: PathBuf::from("/App/Resources/git/bin/git") });
    let no_copy = Probe { bundled: None, use_bundled: true, ..mac_without_git() };
    assert_eq!(choose(&no_copy).source, Source::None);
}

#[test]
fn installing_git_later_takes_over_from_the_included_one() {
    let before = Probe { use_bundled: true, ..mac_without_git() };
    let after = Probe { apple_tools: true, ..before };
    assert_eq!(choose(&after).source, Source::Path);
}
