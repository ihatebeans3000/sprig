<div align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="112" alt="">
  <h1>Sprig</h1>
  <p>A git client for macOS and Windows that runs the git you already have.<br>
  The branch graph, staging line by line, and a search that finds anything, all within reach of the keyboard.</p>
  <p><b>English</b> · <a href="README.ko.md">한국어</a></p>
</div>

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/history-light.png">
  <img src="docs/readme/history-dark.png" alt="Sprig's history view: the branch graph, a commit's message, its changed files and diff">
</picture>

## History you can read

Every branch on one graph, with merges drawn as curves and stashes as gray lines off the commits they were made on.
Pick a commit to read its message (issue numbers and links work), the files it changed and the diff, inline or side by
side. Show all branches, the current one, a single branch or tag, or one file's history. Hide the branches you don't
care about with the eye in the sidebar.

## Stage exactly what you mean

<img src="docs/readme/changes.png" alt="The Changes view: unstaged and staged files, a diff and the commit box">

Stage, unstage or discard a file, a folder, a hunk or just the lines you select. Commit with <kbd>⌘</kbd><kbd>↵</kbd>,
or commit and push with <kbd>⌘</kbd><kbd>⇧</kbd><kbd>↵</kbd>. Amend is there too, though not for a commit that's
already pushed. Discarded something by mistake? **Restore discarded changes** brings it back.

## Find anything with ⌘T

<img src="docs/readme/search.png" alt="Search everywhere: files and commits matching a query">

One box for actions, branches, files, commits (message, author or hash), tags and recent repositories. Press
<kbd>⌘</kbd><kbd>T</kbd> or <kbd>⇧</kbd> twice. <kbd>↵</kbd> opens, <kbd>⌘</kbd><kbd>↵</kbd> runs the second action
(check out a branch, show a file's history). Long groups end in a **more** row that shows the next ones in place.

## Read code without leaving

<img src="docs/readme/files.png" alt="The Files view: the file tree and a file open in the editor">

Browse the working tree, edit and save, and see which lines changed since the last commit or since the branch started.
Blame, a file's history, comparing a file with another branch, find in files (<kbd>⌘</kbd><kbd>⇧</kbd><kbd>F</kbd>) and
go to definition are all in the Files view.

## Rewrite history, then undo it if you need to

<img src="docs/readme/edit-history.png" alt="Edit history: pick, reword, squash, fixup or drop each commit">

**Edit history from here** reorders, rewords, squashes, fixes up or drops commits. Sprig sets your uncommitted changes
aside and puts them back afterwards, and warns when the commits are already pushed. **Branch history** undoes a reset,
an amend or a rebase.

## And also

- **Branches and remotes**: a folder tree with a filter and arrow keys, fetch, pull (rebase, stash first) and push (another name, tags, force with lease). A server that made a tag again on another commit gets a **Review…** instead of an error
- **Worktrees and submodules**: open and remove worktrees, and see which one has a branch checked out. Set up, open, add and remove submodules
- **Merging**: merge (squash too), cherry-pick, revert, reset soft, mixed or hard, apply a patch, and Git Flow features, releases and hotfixes
- **Conflicts**: pick a side for each conflict in the editor, <kbd>⌘</kbd><kbd>S</kbd> saves and marks the file resolved, and a banner offers Continue or Abort
- **Hosting**: open the pull request or merge request page on GitHub and GitLab, open the repository in your editor or terminal, or the branch on the web
- **Accounts**: sign in to GitHub, or connect GitLab, Bitbucket and Gitea with a token. Tokens go only into your OS keychain, through git's credential helper
- **Images**: before and after for changed pictures, and SVGs as text or as pictures
- **Tabs**: several repositories side by side; drag to reorder
- **Looks**: four themes (Sprig Night, Graphite, Midnight, Paper) and your own colours, fonts and density. A translucent window on macOS, and 120 Hz on ProMotion displays
- **Always current**: Sprig watches the working tree and reloads by itself, and can fetch in the background

## Install

Download the latest build from [Releases](../../releases/latest):

| | File |
|---|---|
| macOS (Apple silicon) | `Sprig_<version>_aarch64.dmg` |
| Windows 10 and 11 (x64) | `Sprig_<version>_x64-setup.exe` |

Sprig uses the `git` on your computer. If it can't find one, it helps you install it first.

The builds aren't code-signed. On macOS, open Sprig once from **System Settings → Privacy & Security → Open Anyway**, or
run `xattr -dr com.apple.quarantine /Applications/Sprig.app`. On Windows, choose **More info → Run anyway** in the
SmartScreen prompt.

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

See [docs/development.md](docs/development.md) for running from source, the tests, releases, the app icons and the
GitHub sign-in setup.

## License

[MIT](LICENSE)

## Credits

The git command arguments were based on `src/Commands` in [SourceGit](https://github.com/sourcegit-scm/sourcegit) (MIT).
No code was copied from it. Fonts: [Pretendard](https://github.com/orioncactus/pretendard) and
[JetBrains Mono](https://www.jetbrains.com/lp/mono/), both under the SIL Open Font License 1.1.
