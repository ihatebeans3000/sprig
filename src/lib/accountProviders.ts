// Hosting services you can connect. "Create a token" opens the token creation page with the needed scopes prefilled.
import type { Account } from "@/lib/types";

export type AccountProvider = Account["provider"];

export interface ProviderInfo {
  id: AccountProvider;
  label: string;
  defaultHost: string;
  /** Whether the username must be typed in (Bitbucket authenticates with username + token; for others there's no way to verify it). */
  needsUsername: boolean;
  tokenHelp: string;
  tokenUrl: (host: string) => string | null;
}

export const PROVIDERS: ProviderInfo[] = [
  {
    id: "github", label: "GitHub", defaultHost: "github.com", needsUsername: false,
    tokenHelp: "Classic token with repo and read:user.",
    tokenUrl: (h) => (h === "github.com" ? "https://github.com/settings/tokens/new?scopes=repo,read:user,user:email&description=Sprig" : `https://${h}/settings/tokens/new?scopes=repo,read:user&description=Sprig`),
  },
  {
    id: "gitlab", label: "GitLab", defaultHost: "gitlab.com", needsUsername: false,
    tokenHelp: "Personal access token with api, read_user, read_repository and write_repository.",
    tokenUrl: (h) => `https://${h}/-/user_settings/personal_access_tokens?name=Sprig&scopes=api,read_user,read_repository,write_repository`,
  },
  {
    id: "bitbucket", label: "Bitbucket", defaultHost: "bitbucket.org", needsUsername: true,
    tokenHelp: "API token with repository read and write. Enter your Bitbucket user name too.",
    tokenUrl: () => "https://id.atlassian.com/manage-profile/security/api-tokens",
  },
  {
    id: "gitea", label: "Gitea", defaultHost: "", needsUsername: false,
    tokenHelp: "Access token with repository and user read access.",
    tokenUrl: (h) => (h ? `https://${h}/user/settings/applications` : null),
  },
  {
    id: "other", label: "Other", defaultHost: "", needsUsername: true,
    tokenHelp: "Saved for git over HTTPS. Sprig can't check it.",
    tokenUrl: () => null,
  },
];

export function providerInfo(id: AccountProvider): ProviderInfo {
  return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[PROVIDERS.length - 1];
}
