// App-level commands: settings, accounts, file watching, opening files.
import { invoke } from "@tauri-apps/api/core";
import { runSafely } from "@/lib/result";
import type { Launcher } from "@/lib/launch";
import type { DeviceCode, SignInPoll } from "@/lib/signInTypes";
import type { GitInfo } from "@/lib/gitInfo";
import type { Account, HostedRepo, Profile, Settings } from "@/lib/types";

const call = <T>(cmd: string, args: Record<string, unknown> = {}) => runSafely(() => invoke<T>(cmd, args));

export const appApi = {
  fetchSettings: () => call<Settings>("get_settings"),
  saveSettings: (settings: Settings) => call<Settings>("save_settings", { settings }),
  /** Which git runs and its version, looked up again each time. */
  fetchGitInfo: () => call<GitInfo>("git_info"),
  /** Opens Apple's installer for the Command Line Tools (macOS). */
  installCommandLineTools: () => call<null>("install_command_line_tools"),
  /** Whether Apple's installer is still open (asking, or installing). */
  installerOpen: () => call<boolean>("command_line_tools_installer_open"),
  fetchAccounts: () => call<Account[]>("list_accounts"),
  addAccount: (account: Account, token: string) => call<Account[]>("add_account", { account, token }),
  verifyAccount: (account: Account, token: string) => call<Profile>("verify_account", { account, token }),
  /** Repos this account can clone (most recently updated first). Uses the token git stored. */
  fetchAccountRepos: (account: Account) => call<HostedRepo[]>("list_account_repos", { account }),
  removeAccount: (host: string, username: string) => call<Account[]>("remove_account", { host, username }),
  /** GitHub sign-in: whether this build has a client ID, get a code, poll approval once (on approval the account is saved too). */
  githubSignInReady: () => call<boolean>("github_sign_in_ready"),
  githubSignInStart: () => call<DeviceCode>("github_sign_in_start"),
  githubSignInPoll: (deviceCode: string) => call<SignInPoll>("github_sign_in_poll", { deviceCode }),
  watchRepo: (repo: string) => call<void>("watch_repo", { repo }),
  unwatchRepo: () => call<void>("unwatch_repo"),
  openFile: (repo: string, path: string, editor: string) => call<void>("open_file", { repo, path, editor }),
  /** Developer apps installed here that can open the repository, with their icons. */
  listLaunchers: () => call<Launcher[]>("list_launchers"),
  openWith: (repo: string, id: string) => call<void>("open_with", { repo, id }),
  revealFile: (repo: string, path: string) => call<void>("reveal_file", { repo, path }),
};

export const DEFAULT_SETTINGS: Settings = {
  gitPath: "",
  historyScope: "all",
  diffContext: 3,
  ignoreWhitespace: false,
  pullRebase: false,
  autoFetchMinutes: 10,
  fontSize: 13,
  confirmDiscard: true,
  confirmGitActions: true,
  autoUpdate: true,
  treeView: false,
  editorCommand: "",
  chromeOpacity: 55,
  contentOpacity: 100,
  theme: "sprig-night",
  colorOverrides: {},
  uiFont: "",
  monoFont: "",
  codeFontSize: 12,
  tabSize: 4,
  density: "regular",
  cornerRadius: 6,
  sidebarWidth: 260,
  authorPictures: "gravatar",
  graphPalette: "sprig",
  graphStyle: "curved",
  graphThickness: "regular",
  graphLaneGap: 14,
  graphOrder: "date",
  issueUrl: "",
  syntaxHighlight: true,
  historySplit: 40,
  fileListWidth: 340,
  hiddenRefs: {},
  blurRadius: 24,
  windowBackdrop: "acrylic",
  repoTabs: null,
  sidebarCollapsed: false,
  cloneFolder: "",
  detailInfoHeight: 0,
  filesCompare: "commit",
  compareBases: {},
};
