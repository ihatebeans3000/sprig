use super::*;

fn mac_without_git() -> Probe {
    Probe { on_path: Some(PathBuf::from(APPLE_STUB)), ..Probe::default() }
}

#[test]
fn a_set_path_wins_over_everything() {
    let p = Probe { configured: " /opt/git/bin/git ".into(), env: Some("/env/git".into()), apple_tools: true, ..mac_without_git() };
    assert_eq!(choose(&p), Choice { source: Source::Settings, program: PathBuf::from("/opt/git/bin/git") });
}

#[test]
fn sprig_git_comes_next() {
    let p = Probe { env: Some("/env/git".into()), ..mac_without_git() };
    assert_eq!(choose(&p).source, Source::Env);
}

#[test]
fn path_git_is_used_as_before_when_it_is_real() {
    let p = Probe { on_path: Some(PathBuf::from("/usr/local/bin/git")), known: Some("/opt/homebrew/bin/git".into()), ..mac_without_git() };
    assert_eq!(choose(&p), Choice { source: Source::Path, program: PathBuf::from("/usr/local/bin/git") });
    let tools = Probe { apple_tools: true, ..mac_without_git() };
    assert_eq!(choose(&tools), Choice { source: Source::Path, program: PathBuf::from(APPLE_STUB) });
}

#[cfg(target_os = "macos")]
#[test]
fn the_apple_stub_alone_is_not_git() {
    assert_eq!(choose(&mac_without_git()).source, Source::None);
}

#[test]
fn git_installed_after_start_is_found_where_installers_put_it() {
    let nothing = Probe::default();
    assert_eq!(choose(&nothing).source, Source::None);
    let installed = Probe { known: Some(PathBuf::from(r"C:\Program Files\Git\cmd\git.exe")), ..Probe::default() };
    assert_eq!(choose(&installed), Choice { source: Source::Known, program: PathBuf::from(r"C:\Program Files\Git\cmd\git.exe") });
}
