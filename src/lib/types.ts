// Types matching the Rust structs 1:1. Field names follow serde camelCase.

export type ChangeKind =
  | "modified"
  | "added"
  | "deleted"
  | "renamed"
  | "copied"
  | "typechange"
  | "untracked"
  | "conflicted";

export interface FileChange {
  path: string;
  origPath: string | null;
  kind: ChangeKind;
  conflict: string | null;
}

export interface HeadState {
  branch: string | null;
  oid: string | null;
  detached: boolean;
  unborn: boolean;
  upstream: string | null;
  ahead: number;
  behind: number;
}

export interface Status {
  head: HeadState;
  operation: Operation | null;
  staged: FileChange[];
  unstaged: FileChange[];
  conflicted: FileChange[];
}

export interface RepoInfo {
  root: string;
  name: string;
  isLinkedWorktree: boolean;
}

export type LineKind = "context" | "add" | "del";

export interface DiffLine {
  kind: LineKind;
  oldNo: number | null;
  newNo: number | null;
  text: string;
  noNewline: boolean;
}

export interface Hunk {
  header: string;
  lines: DiffLine[];
}

export interface FileDiff {
  path: string;
  binary: boolean;
  newFile: boolean;
  deletedFile: boolean;
  truncated: boolean;
  hunks: Hunk[];
}

/** Which side's diff to show. Set by the file list group. */
export type DiffSource = "unstaged" | "staged" | "untracked";

/** stash: added by the page (stash@{n}) on a stash's own row, not by the backend's log. */
export type RefKind = "head" | "detached" | "branch" | "remote" | "tag" | "stash";

export interface CommitRef {
  name: string;
  kind: RefKind;
}

export interface Commit {
  oid: string;
  parents: string[];
  refs: CommitRef[];
  authorName: string;
  authorEmail: string;
  authorTime: number;
  subject: string;
}

export interface Branch {
  name: string;
  remote: boolean;
  current: boolean;
  oid: string;
  upstream: string | null;
  track: string | null;
  committedAt: number;
}

/** Item picked in the file list, and where to read its diff from. */
export interface FileSelection {
  file: FileChange;
  source: DiffSource;
}

export type Operation = "merge" | "rebase" | "cherry-pick" | "revert";

export interface Remote {
  name: string;
  url: string;
  /** url with an SSH host alias (~/.ssh/config Host) replaced by the real host name; null when it has none. */
  resolvedUrl?: string | null;
}

export interface Tag {
  name: string;
  oid: string;
}

export interface StashEntry {
  index: number;
  oid: string;
  createdAt: number;
  message: string;
  /** The commit it was made on, then git's own commits holding the index and (with -u) the untracked files. */
  parents: string[];
  authorName: string;
  authorEmail: string;
}

/** A repository inside this one. state: ok, moved (another commit than the recorded one is checked out), uninitialized, conflict. */
export interface Submodule {
  name: string;
  path: string;
  url: string;
  recorded: string;
  current: string | null;
  state: "ok" | "moved" | "uninitialized" | "conflict";
  hasChanges: boolean;
}

export interface Identity {
  name: string;
  email: string;
}

/** One file in the Files view. */
export interface RepoFile {
  path: string;
  kind: "file" | "link" | "submodule";
  isUntracked: boolean;
}

/** Content for viewing/editing in the Files view. text has line endings converted to \n (null if it can't be shown; see reason). */
export interface FileContent {
  text: string | null;
  reason: "binary" | "too-large" | "not-utf8" | "link" | "submodule" | "missing" | null;
  size: number;
  /** SHA-256 of the bytes read. Checked on save to confirm the disk is unchanged. */
  hash: string;
  lineEnding: "lf" | "crlf" | "mixed" | "none";
  bom: boolean;
  isEditable: boolean;
  linkTarget: string | null;
}

export type { BlameGroup, BranchStart, Definition, FilesCompare, GrepHit } from "@/lib/fileTypes";
import type { FilesCompare } from "@/lib/fileTypes";

/** One repo fetched from an account (clone dialog list). */
export interface HostedRepo {
  /** owner/name (group/sub/name on GitLab). */
  fullName: string;
  description: string | null;
  /** null if the service doesn't provide it. */
  isPrivate: boolean | null;
  httpsUrl: string;
  sshUrl: string | null;
  /** ISO 8601. */
  updatedAt: string | null;
}

export interface Account {
  provider: "github" | "gitlab" | "bitbucket" | "gitea" | "other";
  host: string;
  username: string;
}

export interface Settings {
  gitPath: string;
  historyScope: "current" | "all";
  diffContext: number;
  ignoreWhitespace: boolean;
  pullRebase: boolean;
  autoFetchMinutes: number;
  fontSize: number;
  confirmDiscard: boolean;
  /** Ask before fetch, pull, push, applying a stash, cherry-pick and prune. */
  confirmGitActions: boolean;
  /** Look for a newer release now and then (release builds only). */
  autoUpdate: boolean;
  treeView: boolean;
  editorCommand: string;
  /** macOS window opacity (%): sidebar, toolbar, welcome screen. */
  chromeOpacity: number;
  /** macOS window opacity (%): changes list, diff, history. */
  contentOpacity: number;
  theme: string;
  /** Colors overlaid on the preset (#rrggbb). Keys are ThemePalette keys. */
  colorOverrides: Record<string, string>;
  uiFont: string;
  monoFont: string;
  codeFontSize: number;
  tabSize: number;
  density: "compact" | "regular" | "comfortable";
  cornerRadius: number;
  sidebarWidth: number;
  /** gravatar: Gravatar/GitHub avatar (initials if none), initials: initials only. */
  authorPictures: "gravatar" | "initials";
  graphPalette: string;
  graphStyle: "curved" | "angular" | "metro";
  graphThickness: "thin" | "regular" | "bold";
  /** Spacing between commit graph lanes (px). */
  graphLaneGap: number;
  /** History order: date (time order, branches interleave) or topo (each branch's commits together). */
  graphOrder: "date" | "topo";
  /** URL that #123 in commit messages opens; the number goes in {id}. Empty: automatic for GitHub remotes only. */
  issueUrl: string;
  syntaxHighlight: boolean;
  /** Commit list height in the history screen (%). */
  historySplit: number;
  /** File list width in changes and commit detail (px). */
  fileListWidth: number;
  /** Repo path → refs hidden from history (patterns like refs/heads/x, refs/heads/feature/*). */
  hiddenRefs: Record<string, string[]>;
  /** macOS window background blur radius (px). 0 = no blur. */
  blurRadius: number;
  /** Windows 11 window backdrop. */
  windowBackdrop: "acrylic" | "mica" | "solid";
  /** Open repo tabs (repo roots, in display order). null = never set yet. */
  repoTabs: string[] | null;
  /** Whether the sidebar is collapsed (⌘S). */
  sidebarCollapsed: boolean;
  /** Parent folder of the last clone. Empty: the most recent repo's parent folder. */
  cloneFolder: string;
  /** Commit detail info strip height (px). 0 = fit content (max 260px). */
  detailInfoHeight: number;
  /** What the Files view marks changes against: the last commit, or where the branch started from its base. */
  filesCompare: FilesCompare;
  /** Repository root → the branch picked to compare with (none: found from Git Flow or the remote's default branch). */
  compareBases: Record<string, string>;
}


export interface DiffOptions {
  context: number;
  ignoreWhitespace: boolean;
}

export type HunkAction = "stage" | "unstage" | "discard";

export interface Worktree {
  path: string;
  branch: string | null;
  head: string;
  isMain: boolean;
  isLocked: boolean;
  isPrunable: boolean;
}

/** What the history screen shows: current branch, all branches, a specific branch, a specific file. */
export interface HistoryTarget {
  all: boolean;
  rev: string | null;
  path: string | null;
}

/** Account verification result (the service's "current user" info). avatar is a data URL. */
export interface FileStat {
  path: string;
  additions: number | null;
  deletions: number | null;
}

export interface CommitDetails {
  committerName: string;
  committerEmail: string;
  committerTime: number;
  message: string;
  stats: FileStat[];
}

export interface Profile {
  username: string;
  name: string | null;
  avatar: string | null;
}
