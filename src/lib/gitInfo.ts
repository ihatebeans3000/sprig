// Which git Sprig runs, as the backend reports it.
/** Where the git Sprig runs comes from (src-tauri/src/git/program.rs). */
export type GitSource = "settings" | "env" | "path" | "homebrew" | "bundled" | "none";

export interface GitInfo {
  source: GitSource;
  path: string | null;
  version: string | null;
  error: string | null;
  /** This build carries a git of its own that can be chosen. */
  bundledAvailable: boolean;
  /** macOS without the developer tools: Apple's installer can be opened. */
  canInstallTools: boolean;
}
