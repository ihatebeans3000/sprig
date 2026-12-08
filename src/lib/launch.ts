// Opening the repository elsewhere: developer apps installed here (see launch.rs) and the remote's web pages.
import { detectProvider, hostUrlOf, parseRemoteUrl, type Provider } from "@/lib/provider";
import type { Account, Branch, HeadState, Remote } from "@/lib/types";

export interface Launcher {
  id: string;
  name: string;
  kind: "editor" | "ide" | "terminal";
  /** PNG data URL of the app's icon, when it could be read. */
  icon: string | null;
}

const PROVIDER_NAME: Partial<Record<Provider, string>> = { github: "GitHub", gitlab: "GitLab", bitbucket: "Bitbucket", gitea: "Gitea", azure: "Azure DevOps" };

/** A branch name as a URL path: each part encoded, the slashes kept. */
const asPath = (branch: string) => encodeURIComponent(branch).replace(/%2F/g, "/");

/** https://host/group/project for a remote, or null when its address can't be read. */
function homeOf(remote: Remote): string | null {
  const parsed = parseRemoteUrl(hostUrlOf(remote));
  return parsed ? `https://${parsed.host}/${parsed.path.replace(/\.git$/, "").replace(/\/+$/, "")}` : null;
}

/** The branch's page, by host kind; other hosts get the repository's home. */
function branchPath(provider: Provider, branch: string): string {
  const b = asPath(branch);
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
  const home = remote && homeOf(remote);
  if (!remote || !home) return null;
  const provider = detectProvider(hostUrlOf(remote), accounts);
  const branch = upstream.startsWith(`${remote.name}/`) ? upstream.slice(remote.name.length + 1) : null;
  return { url: branch ? home + branchPath(provider, branch) : home, label: `Open on ${PROVIDER_NAME[provider] ?? "the web"}` };
}

/** The page that starts a pull request (GitHub) or merge request (GitLab) from `branch` on `remote`. null on other hosts. */
export function newRequestPage(remote: Remote, branch: string, accounts: Account[]): { url: string; label: string } | null {
  const home = homeOf(remote);
  const provider = detectProvider(hostUrlOf(remote), accounts);
  if (!home) return null;
  if (provider === "github") return { url: `${home}/pull/new/${asPath(branch)}`, label: "Create pull request" };
  if (provider !== "gitlab") return null;
  return { url: `${home}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${encodeURIComponent(branch)}`, label: "Create merge request" };
}

/**
 * The new request page for a branch: a remote branch itself, a local one through its upstream. A local branch without one
 * gets the page of the remote it would go to, with pushed false. null when the host has no such page.
 */
export function branchRequestPage(b: Branch, remotes: Remote[], accounts: Account[]) {
  const source = b.remote ? b.name : b.upstream;
  const remote = source ? remotes.find((r) => source.startsWith(`${r.name}/`)) : remotes.find((r) => r.name === "origin") ?? remotes[0];
  if (!remote) return null;
  const branch = source ? source.slice(remote.name.length + 1) : b.name;
  const page = newRequestPage(remote, branch, accounts);
  return page && { ...page, branch, pushed: source !== null };
}
