// Clone dialog's "From an account": accounts that can list repos, and the chosen account's repos.
// An account's list, once fetched, shows instantly after reopening the dialog (refresh fetches it again).
import { useEffect, useState } from "react";
import { appApi } from "@/lib/apiApp";
import type { Account, HostedRepo } from "@/lib/types";

/** Services with a repo list API. */
const LISTABLE = new Set<Account["provider"]>(["github", "gitlab", "gitea", "bitbucket"]);

export type RepoList =
  | { phase: "loading" }
  | { phase: "ready"; repos: HostedRepo[] }
  | { phase: "failed"; error: string };

const cache = new Map<string, HostedRepo[]>();
export const accountKey = (a: Account) => `${a.provider}|${a.host}|${a.username}`;

export function useListableAccounts(): Account[] | null {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  useEffect(() => {
    void appApi.fetchAccounts().then((r) => setAccounts(r.success ? r.data.filter((a) => LISTABLE.has(a.provider)) : []));
  }, []);
  return accounts;
}

export function useAccountRepos(account: Account | null) {
  const key = account ? accountKey(account) : "";
  const [state, setState] = useState<RepoList>({ phase: "loading" });
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!account) return;
    const hit = cache.get(key);
    if (hit) return setState({ phase: "ready", repos: hit });
    let isStale = false;
    setState({ phase: "loading" });
    void appApi.fetchAccountRepos(account).then((res) => {
      if (isStale) return;
      if (res.success) cache.set(key, res.data);
      setState(res.success ? { phase: "ready", repos: res.data } : { phase: "failed", error: res.error });
    });
    return () => { isStale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, round]);
  return { state, refresh: () => { cache.delete(key); setRound((n) => n + 1); } };
}

/** Repos whose name or description contains every word typed in the field. */
export function filterRepos(repos: HostedRepo[], query: string): HostedRepo[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return repos;
  return repos.filter((r) => {
    const hay = `${r.fullName} ${r.description ?? ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
