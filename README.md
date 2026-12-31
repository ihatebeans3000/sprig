<div align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="112" alt="">
  <h1>Sprig</h1>
  <p><b>English</b> · <a href="README.ko.md">한국어</a></p>
</div>

Sprig is a git client for macOS (Apple silicon) and Windows (x64). Every operation runs the `git` installed on your
computer. It's a personal project.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/history-light.png">
  <img src="docs/readme/history-dark.png" alt="Sprig's history view: the branch graph, a commit's message, its changed files and diff">
</picture>

## History

All branches are drawn on one graph. Merges are curves, and a stash is a gray line from the commit it was made on.
Select a commit to see its message, the files it changed and the diff, inline or side by side. Issue numbers and links
in the message can be clicked. The graph can show all branches, the current branch, one branch or tag, or the history
of one file. The eye icon in the sidebar hides a branch from the graph.

## Changes

<img src="docs/readme/changes.png" alt="The Changes view: unstaged and staged files, a diff and the commit box">

Stage, unstage or discard a file, a folder, a hunk or the selected lines. <kbd>⌘</kbd><kbd>↵</kbd> commits and
<kbd>⌘</kbd><kbd>⇧</kbd><kbd>↵</kbd> commits and pushes. Amend is blocked for a commit that's already pushed.
**Restore discarded changes** gets back what you discarded.

## Search

<img src="docs/readme/search.png" alt="Search everywhere: files and commits matching a query">

<kbd>⌘</kbd><kbd>T</kbd>, or <kbd>⇧</kbd> pressed twice, opens one search box for actions, branches, files, commits
(by message, author or hash), tags and recent repositories. <kbd>↵</kbd> opens the result. <kbd>⌘</kbd><kbd>↵</kbd>
runs its second action, such as checking out a branch or showing a file's history. A group with more results ends in a
**more** row that adds the next ones to the list.

## Files

<img src="docs/readme/files.png" alt="The Files view: the file tree and a file open in the editor">

Browse the working tree and edit files. The editor marks the lines changed since the last commit or since the branch
started. Blame, file history, comparing a file with another branch, find in files (<kbd>⌘</kbd><kbd>⇧</kbd><kbd>F</kbd>)
and go to definition are in this view.

## Edit history

<img src="docs/readme/edit-history.png" alt="Edit history: pick, reword, squash, fixup or drop each commit">

**Edit history from here** reorders, rewords, squashes, fixes up or drops commits. Uncommitted changes are set aside
during the edit and put back afterwards. If some of the commits are already pushed, Sprig says so before it starts.
**Branch history** undoes a reset, an amend or a rebase.

## Other features

- Branches and tags in a folder tree, with a filter and arrow keys
- Fetch, pull (rebase, stash first) and push (to another name, with tags, force with lease). When a fetch finds a tag
  the server has on another commit, your tag stays and **Review…** shows both commits before replacing it
- Merge (also squash), cherry-pick, revert, reset (soft, mixed, hard), apply a patch, Git Flow
- Conflicts are resolved in the editor: pick a side for each one, save to mark the file resolved, then Continue or Abort
- Worktrees (open, remove, see which one has a branch checked out) and submodules (set up, open, add, remove)
- GitHub sign-in, and tokens for GitLab, Bitbucket and Gitea, stored in the OS keychain through git's credential helper
- Open the pull request or merge request page on GitHub and GitLab, the repository in your editor or terminal, or the
  branch on the web
- Changed images are shown before and after; an SVG shows its text diff, with a switch to the pictures
- Sprig watches the working tree and reloads when files change, and fetches in the background every 10 minutes (set
  in Settings, 0 turns it off)
- Several repositories in tabs, which you can drag to reorder
- Four themes and settings for colors, fonts and density. On macOS, a translucent window and 120 Hz on ProMotion
  displays

## Install

Download the latest build from [Releases](../../releases/latest):

| | File |
|---|---|
| macOS (Apple silicon) | `Sprig_<version>_aarch64.dmg` |
| Windows 10 and 11 (x64) | `Sprig_<version>_x64-setup.exe` |

If git isn't installed, Sprig says how to install it, or you can set where it is in **Settings → Git**.

The builds aren't code-signed. On macOS, open Sprig once from **System Settings → Privacy & Security → Open Anyway**, or
run `xattr -dr com.apple.quarantine /Applications/Sprig.app`. On Windows, choose **More info → Run anyway** in the
SmartScreen prompt. After that, Sprig checks for new releases a little after launch and every 6 hours, downloads
them, and installs one when you choose **Restart to update**. The check can be turned off in Settings.

## Keyboard

| | macOS |
|---|---|
| Search everywhere | <kbd>⌘</kbd><kbd>T</kbd> or <kbd>⇧</kbd> <kbd>⇧</kbd> |
| Changes, History, Files | <kbd>⌘</kbd><kbd>1</kbd> <kbd>⌘</kbd><kbd>2</kbd> <kbd>⌘</kbd><kbd>3</kbd> |
| Stage or unstage the selection | <kbd>↵</kbd> or <kbd>⌘</kbd><kbd>S</kbd> |
| Stage everything | <kbd>⌘</kbd><kbd>⌥</kbd><kbd>⇧</kbd><kbd>S</kbd> |
| Discard the selection | <kbd>⌫</kbd> |
| Commit / commit and push | <kbd>⌘</kbd><kbd>↵</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>↵</kbd> |
| Fetch / pull / push | <kbd>⌘</kbd><kbd>⌥</kbd><kbd>F</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>L</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>P</kbd> (add <kbd>⌥</kbd> for options) |
| New branch / stash | <kbd>⌘</kbd><kbd>⇧</kbd><kbd>B</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>S</kbd> |
| Find in files | <kbd>⌘</kbd><kbd>⇧</kbd><kbd>F</kbd> |
| Show or hide the sidebar | <kbd>⌘</kbd><kbd>⌥</kbd><kbd>S</kbd> |
| Next or previous tab | <kbd>⌃</kbd><kbd>Tab</kbd> / <kbd>⌃</kbd><kbd>⇧</kbd><kbd>Tab</kbd> |
| Settings | <kbd>⌘</kbd><kbd>,</kbd> |

On Windows, use <kbd>Ctrl</kbd> for <kbd>⌘</kbd> and <kbd>Alt</kbd> for <kbd>⌥</kbd>. The full list is in
**Settings → Shortcuts**.

## Building

[docs/development.md](docs/development.md) covers running from source, the tests, releases, the app icons and the
GitHub sign-in setup.

## License

[MIT](LICENSE)

## Credits

The git command arguments were based on `src/Commands` in [SourceGit](https://github.com/sourcegit-scm/sourcegit) (MIT).
No code was copied from it. Fonts: [Pretendard](https://github.com/orioncactus/pretendard) and
[JetBrains Mono](https://www.jetbrains.com/lp/mono/), both under the SIL Open Font License 1.1.
