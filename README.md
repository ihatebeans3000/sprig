# Sprig

A git client for Mac and Windows. Tauri 2 + React + TypeScript; git operations are done in Rust by calling the `git` CLI.

## Running

```sh
pnpm install
pnpm tauri dev            # dev run (hot reload)
pnpm tauri build --debug --no-bundle   # debug executable: src-tauri/target/debug/sprig
pnpm tauri build          # release build (.app / .dmg; build Windows on Windows)
```

To check the UI in a browser only: `pnpm dev`, then http://localhost:1420 (the mock backend is attached).

## Logo and app icons

The sources are the SVGs in `design/logo/` (option 1: graph branch, sprout color, dark background, optically centered).
`sprig-icon-mac.svg` follows the Apple grid (824 tile + 100 margin, shadow), `sprig-icon-win.svg` is a tile with no margin,
and `sprig-github.png` is for the GitHub OAuth app logo. To regenerate the icons:

```sh
cd design/logo && for f in sprig-icon-mac sprig-icon-win sprig-github; do rsvg-convert $f.svg -o $f.png; done && cd ../..
pnpm tauri icon design/logo/sprig-icon-mac.png -o /tmp/sprig-mac   # take icon.icns, icon.png, 32x32, 128x128(@2x) from here
pnpm tauri icon design/logo/sprig-icon-win.png -o /tmp/sprig-win   # take icon.ico, Square*Logo, StoreLogo from here
```

The unbundled executable (`target/debug/sprig`) may show the default icon in the Dock. To see the icon as well, run
`pnpm tauri build --debug --bundles app`, then `open src-tauri/target/debug/bundle/macos/Sprig.app`.

## GitHub sign-in (OAuth)

[Sign In with GitHub] under Settings > Accounts > Add Account > GitHub uses the OAuth Device Flow. No client secret is used;
the client ID (a public value) of the Sprig OAuth App registered on GitHub goes in `SPRIG_CLIENT_ID` in `src-tauri/src/github_oauth.rs`.
To test with a different app, override it at build or run time with `SPRIG_GITHUB_CLIENT_ID=<id>`.

In that OAuth App's settings, turn **Enable Device Flow** on and **Expire user access tokens** off. Sprig can't refresh tokens yet,
so when it receives an expiring token it doesn't store it and tells you to turn that setting off.

The requested scopes are `repo read:org workflow`. The received token is never passed to the UI; it is stored in the git credential helper (keychain).
Removing the account leaves the authorization on GitHub, so to disconnect completely, revoke Sprig under GitHub > Settings > Applications.

## Tests

```sh
cd src-tauri && cargo test        # git operations and IPC contract checks against temporary repositories (21)
pnpm build                         # type check + bundle
```

## Features

- **Changes**: Unstaged/Staged/Conflicts lists (switch between list and folder tree), stage/unstage/discard per file or folder, stage/unstage/discard per hunk, commit (+amend: blocked for commits already pushed to the remote; turning amend on fills in the last message)
- **History**: lane graph (merge and branch curves), virtual scrolling and paged loading, current branch / all branches / a specific branch or tag / file history, ↑↓ navigation, commit details (message, changed files, diff)
- **Commit context menu**: copy hash or message, create a branch or tag here, checkout (detached), cherry-pick, revert, reset soft/mixed/hard
- **Sidebar**: branches as a `/` folder tree (local and remote), tags, stashes, filter. Click to show its history, double-click to check out, right-click for merge/rename/delete/new branch/tag/copy, stash apply/pop/drop
- **Remote**: fetch / pull (optional rebase) / push (sets the upstream automatically; asks to force-with-lease when rejected), background fetch (interval in minutes in settings, 0 turns it off)
- **Operations in progress**: when a merge, rebase, cherry-pick or revert stops, a banner appears at the top with Continue/Abort; conflicted files get Ours/Theirs
- **Search everywhere**: ⌘T (Ctrl+T on Windows) or Shift twice. Actions, branches, files, commits (message, author, hash), tags, recent repositories. ↵ opens, ⌘↵ runs the secondary action (checkout, open in editor)
- **Settings (⌘,)**: font size, default history scope, tree view, discard confirmation, editor command, git path (shows the version), pull rebase, auto fetch, diff context lines and ignore whitespace
- **Accounts**: commit author (global and this repository), hosting accounts (GitHub/GitLab/other). Tokens go only into the OS keychain via the git credential helper; Sprig stores only the host and username
- **Shortcuts**: on macOS, the same shortcuts as the menu bar (File, View, Repository); on Windows, the frontend handles the same keys with Ctrl. The list is in Settings > Shortcuts
- **Auto refresh**: watches the working tree and .git (700ms debounce) and reloads on window focus. History is reloaded only when refs have changed
- Reopens the last opened repository on startup
- **Themes (Settings > Theme)**: 4 presets (Sprig Night, Graphite, Midnight, Paper = light), 8 directly settable colors (accent, background, sidebar, text, added, modified, deleted, conflict), fonts (UI and code), font size, code font size, tab width, density, corner radius, sidebar width. Changes preview instantly and are saved
- **macOS window**: the title bar overlays the content (drag the window by the toolbar or sidebar header); two sliders in Theme set the opacity of the sidebar/toolbar and of the content separately (blurred behind with the macOS sidebar effect). Dialogs, the search palette and menus are always opaque
- **Repository switching**: click the repository name at the top of the sidebar for the list of recent repositories. Right-click to open in Finder or the editor, or copy the path
- **Author avatars**: only avatars registered with the repository's remote (by name for GitLab remotes, by the commit's account for GitHub remotes, using the token stored in git), then Gravatar, otherwise initials. "Initials only" in Settings > Accounts turns off external requests
- **Account connections (Settings > Accounts)**: GitHub, GitLab, Bitbucket, Gitea. "Create a token in the browser" opens the token page with the permissions pre-filled; paste the token and it is verified with the server, which shows the name and avatar. Tokens go only into the git credential (keychain)
- **Remote management**: right-click a remote name under Remotes to add, edit (name, URL), delete or copy the URL. Labels in history distinguish the current branch (check), local, remote (hosting logo) and tags
- Opening a repository starts in the history (graph) view
- The webview's default context menu (Reload, Inspect Element) is not shown. With text selected, only Copy; input fields get the system edit menu

## References

The git command arguments were based on `src/Commands` in [SourceGit](https://github.com/sourcegit-scm/sourcegit) (MIT). No code was copied from it.
