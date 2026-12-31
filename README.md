<div align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="112" alt="">
  <h1>Sprig</h1>
  <p><b>English</b> · <a href="README.ko.md">한국어</a></p>
</div>

Sprig is a git client for macOS (Apple silicon) and Windows (x64), built as a personal project. Every operation runs the `git` installed on your computer.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/history-light.png">
  <img src="docs/readme/history-dark.png" alt="Sprig's history view: the branch graph, a commit's message, its changed files and diff">
</picture>

## History

All branches are drawn on a single graph. Merges appear as curves, and stashes appear as gray lines drawn from the commit they were created on. Select a commit to view its message, changed files, and diff, either inline or side by side. Issue numbers and links in commit messages are clickable. The graph can show all branches, the current branch, a single branch or tag, or the history of a single file. Use the eye icon in the sidebar to hide a branch from the graph.

## Changes

<img src="docs/readme/changes.png" alt="The Changes view: unstaged and staged files, a diff and the commit box">

Stage, unstage, or discard changes by file, folder, hunk, or selected lines. Press <kbd>⌘</kbd><kbd>↵</kbd> to commit, or <kbd>⌘</kbd><kbd>⇧</kbd><kbd>↵</kbd> to commit and push. Commits that have already been pushed cannot be amended. **Restore discarded changes** recovers previously discarded changes.

## Search

<img src="docs/readme/search.png" alt="Search everywhere: files and commits matching a query">

Press <kbd>⌘</kbd><kbd>T</kbd>, or press <kbd>⇧</kbd> twice, to open a single search box for actions, branches, files, commits (by message, author, or hash), tags, and recent repositories. Press <kbd>↵</kbd> to open a result, or <kbd>⌘</kbd><kbd>↵</kbd> to run its secondary action, such as checking out a branch or viewing a file's history. When a group has additional matches, a **more** row at the end appends the next set of results to the list.

## Files

<img src="docs/readme/files.png" alt="The Files view: the file tree and a file open in the editor">

Browse the working tree and edit files. The editor marks lines changed since the last commit or since the start of the branch. This view also includes blame, file history, comparing a file against another branch, find in files (<kbd>⌘</kbd><kbd>⇧</kbd><kbd>F</kbd>), and go to definition.

## Edit history

<img src="docs/readme/edit-history.png" alt="Edit history: pick, reword, squash, fixup or drop each commit">

**Edit history from here** lets you reorder, reword, squash, fix up, or drop commits. Uncommitted changes are set aside during the edit and restored afterward. If any of the commits have already been pushed, Sprig lets you know before starting. **Branch history** lets you undo a reset, amend, or rebase.

## Other features

- Branches and tags organized in a folder tree, with filtering and arrow-key navigation
- Fetch, pull (with rebase and stash-first options), and push (to another name, with tags, or force with lease); when a fetch finds a tag pointing to a different commit on the server, your local tag is kept and **Review…** shows both commits before replacing it
- Merge (including squash), cherry-pick, revert, reset (soft, mixed, hard), apply a patch, and Git Flow
- In-editor conflict resolution: pick a side for each conflict, save to mark the file resolved, then choose Continue or Abort
- Worktrees (open, remove, and see which one has a branch checked out) and submodules (set up, open, add, and remove)
- GitHub sign-in and tokens for GitLab, Bitbucket, and Gitea, stored in the OS keychain through git's credential helper
- Open pull request and merge request pages on GitHub and GitLab, open the repository in your editor or terminal, or open a branch on the web
- Before-and-after view for changed images; SVGs show their text diff with a toggle to view the images
- File watching that reloads when the working tree changes, plus background fetching every 10 minutes (configurable in Settings; set to 0 to turn off)
- Multiple repositories open in tabs that can be dragged to reorder
- Four themes and settings for colors, fonts, and density, plus a translucent window and 120 Hz on ProMotion displays on macOS

## Install

Download the latest build from [Releases](../../releases/latest):

| | File |
|---|---|
| macOS (Apple silicon) | `Sprig_<version>_aarch64.dmg` |
| Windows 10 and 11 (x64) | `Sprig_<version>_x64-setup.exe` |

If git is not installed, Sprig shows how to install it, or you can set its path in **Settings → Git**.

The builds are not code-signed. On macOS, open Sprig once via **System Settings → Privacy & Security → Open Anyway**, or run `xattr -dr com.apple.quarantine /Applications/Sprig.app`. On Windows, choose **More info → Run anyway** in the SmartScreen prompt. Once installed, Sprig checks for new releases shortly after launch and every 6 hours, downloads them, and installs an update when you choose **Restart to update**. Update checks can be turned off in Settings.

## Keyboard

| | macOS |
|---|---|
| Search everywhere | <kbd>⌘</kbd><kbd>T</kbd> or <kbd>⇧</kbd> <kbd>⇧</kbd> |
| Changes, History, Files | <kbd>⌘</kbd><kbd>1</kbd> <kbd>⌘</kbd><kbd>2</kbd> <kbd>⌘</kbd><kbd>3</kbd> |
| Stage or unstage selection | <kbd>↵</kbd> or <kbd>⌘</kbd><kbd>S</kbd> |
| Stage everything | <kbd>⌘</kbd><kbd>⌥</kbd><kbd>⇧</kbd><kbd>S</kbd> |
| Discard selection | <kbd>⌫</kbd> |
| Commit / commit and push | <kbd>⌘</kbd><kbd>↵</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>↵</kbd> |
| Fetch / pull / push | <kbd>⌘</kbd><kbd>⌥</kbd><kbd>F</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>L</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>P</kbd> (add <kbd>⌥</kbd> for options) |
| New branch / stash | <kbd>⌘</kbd><kbd>⇧</kbd><kbd>B</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>S</kbd> |
| Find in files | <kbd>⌘</kbd><kbd>⇧</kbd><kbd>F</kbd> |
| Show or hide sidebar | <kbd>⌘</kbd><kbd>⌥</kbd><kbd>S</kbd> |
| Next or previous tab | <kbd>⌃</kbd><kbd>Tab</kbd> / <kbd>⌃</kbd><kbd>⇧</kbd><kbd>Tab</kbd> |
| Settings | <kbd>⌘</kbd><kbd>,</kbd> |

On Windows, use <kbd>Ctrl</kbd> instead of <kbd>⌘</kbd> and <kbd>Alt</kbd> instead of <kbd>⌥</kbd>. The full list is available in **Settings → Shortcuts**.

## Building

[docs/development.md](docs/development.md) covers running from source, testing, releases, app icons, and GitHub sign-in setup.

## License

[MIT](LICENSE)

## Credits

The git command arguments are based on `src/Commands` in [SourceGit](https://github.com/sourcegit-scm/sourcegit) (MIT); no code was copied. Fonts: [Pretendard](https://github.com/orioncactus/pretendard) and [JetBrains Mono](https://www.jetbrains.com/lp/mono/), both licensed under the SIL Open Font License 1.1.
