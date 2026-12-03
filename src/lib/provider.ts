// Determines the hosting type from a remote URL. If the URL doesn't name it (e.g. self-hosted GitLab), uses the account type in settings;
// failing that, guesses from a multi-level group path (only GitLab allows those).
import type { Account, Remote } from "@/lib/types";

export type Provider = "github" | "gitlab" | "bitbucket" | "gitea" | "azure" | "git";

export const PROVIDER_NAMES: Record<Provider, string> = {
  github: "GitHub", gitlab: "GitLab", bitbucket: "Bitbucket", gitea: "Gitea", azure: "Azure DevOps", git: "Git server",
};

/** https://host/a/b.git, ssh://git@host:22/a/b, git@host:a/b.git → { host, path } */
export function parseRemoteUrl(url: string): { host: string; path: string } | null {
  const u = url.trim();
  const scp = /^[\w.-]+@([^:/]+):(.+)$/.exec(u);
  if (scp) return { host: scp[1].toLowerCase(), path: scp[2] };
  const m = /^[a-z+]+:\/\/(?:[^@/]+@)?([^:/]+)(?::\d+)?\/(.+)$/i.exec(u);
  return m ? { host: m[1].toLowerCase(), path: m[2] } : null;
}

function byHostName(host: string): Provider | null {
  if (host.includes("github")) return "github";
  if (host.includes("gitlab")) return "gitlab";
  if (host.includes("bitbucket")) return "bitbucket";
  if (host.includes("gitea") || host.includes("codeberg")) return "gitea";
  if (host.includes("dev.azure.com") || host.endsWith("visualstudio.com")) return "azure";
  return null;
}

export function detectProvider(url: string, accounts: Account[]): Provider {
  const parsed = parseRemoteUrl(url);
  if (!parsed) return "git";
  const named = byHostName(parsed.host);
  if (named) return named;
  const account = accounts.find((a) => a.host.toLowerCase() === parsed.host);
  if (account && account.provider !== "other") return account.provider;
  const depth = parsed.path.replace(/\.git$/, "").split("/").filter(Boolean).length;
  return depth >= 3 ? "gitlab" : "git";
}

/** The address to read the host from: an SSH alias (git@github-work:…) resolved to the real host. */
export const hostUrlOf = (remote: Remote): string => remote.resolvedUrl ?? remote.url;

/** Remote name → { provider, host }. null for remotes not in the list (leftover branches of a deleted remote). */
export function remoteInfo(name: string, remotes: Remote[], accounts: Account[]) {
  const remote = remotes.find((r) => r.name === name);
  if (!remote) return null;
  return { provider: detectProvider(hostUrlOf(remote), accounts), host: parseRemoteUrl(hostUrlOf(remote))?.host ?? "" };
}
