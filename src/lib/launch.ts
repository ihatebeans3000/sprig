// Opening the repository elsewhere: developer apps installed here (see launch.rs) and the remote's web page.
import { detectProvider, parseRemoteUrl, type Provider } from "@/lib/provider";
import type { Account, HeadState, Remote } from "@/lib/types";

export interface Launcher {
  id: string;
  name: string;
  kind: "editor" | "ide" | "terminal";
  /** PNG data URL of the app's icon, when it could be read. */
  icon: string | null;
}

/** Pinned when nothing was chosen yet: an editor, Android Studio and a terminal (Terminal when iTerm isn't there). */
export function defaultPins(installed: Launcher[]): string[] {
  const has = (id: string) => installed.some((l) => l.id === id);
  return ["vscode", "android-studio", has("iterm") ? "iterm" : "terminal"].filter(has);
}

const PROVIDER_NAME: Partial<Record<Provider, string>> = { github: "GitHub", gitlab: "GitLab", bitbucket: "Bitbucket", gitea: "Gitea", azure: "Azure DevOps" };

/** The branch's page, by host kind; other hosts get the repository's home. */
function branchPath(provider: Provider, branch: string): string {
  const b = encodeURIComponent(branch).replace(/%2F/g, "/");
  const paths: Partial<Record<Provider, string>> = { github: `/tree/${b}`, gitlab: `/-/tree/${b}`, bitbucket: `/src/${b}`, gitea: `/src/branch/${b}` };
  return paths[provider] ?? "";
}

/**
 * The web page of the current branch's remote (its upstream's, else origin, else the first remote): the branch's page
 * when the upstream is there, the repository's home otherwise. null when no remote has a web address.
 */
export function remoteWebPage(remotes: Remote[], head: HeadState | undefined, accounts: Account[]): { url: string; label: string } | null {
  const upstream = head?.upstream ?? "";
  const remote = remotes.find((r) => upstream.startsWith(`${r.name}/`)) ?? remotes.find((r) => r.name === "origin") ?? remotes[0];
  const parsed = remote && parseRemoteUrl(remote.url);
  if (!remote || !parsed) return null;
  const provider = detectProvider(remote.url, accounts);
  const home = `https://${parsed.host}/${parsed.path.replace(/\.git$/, "").replace(/\/+$/, "")}`;
  const branch = upstream.startsWith(`${remote.name}/`) ? upstream.slice(remote.name.length + 1) : null;
  return { url: branch ? home + branchPath(provider, branch) : home, label: `Open on ${PROVIDER_NAME[provider] ?? "the web"}` };
}
