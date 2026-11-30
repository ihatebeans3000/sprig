// Hosting account list and connection status. Status is checked by asking the server with the token saved in git.
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { appApi } from "@/lib/apiApp";
import type { Result } from "@/lib/result";
import type { Account, Profile } from "@/lib/types";

export type AccountStatus = { state: "checking" } | { state: "ok"; profile: Profile } | { state: "error"; error: string };

export const accountKey = (a: Account) => `${a.host}/${a.username}`;

function useAccountStatus(accounts: Account[]) {
  const [status, setStatus] = useState<Record<string, AccountStatus>>({});
  useEffect(() => {
    for (const a of accounts.filter((x) => x.provider !== "other")) {
      setStatus((s) => ({ ...s, [accountKey(a)]: { state: "checking" } }));
      void appApi.verifyAccount(a, "").then((r) =>
        setStatus((s) => ({ ...s, [accountKey(a)]: r.success ? { state: "ok", profile: r.data } : { state: "error", error: r.error } })));
    }
  }, [accounts]);
  return status;
}

export function useAccountsModel() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [helper, setHelper] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void appApi.fetchAccounts().then((res) => res.success && setAccounts(res.data));
    void api.fetchCredentialHelper(null).then((res) => setHelper(res.success ? res.data : ""));
  }, []);
  const apply = useCallback((res: Result<Account[]>) => {
    if (res.success) { setAccounts(res.data); setError(null); } else setError(res.error);
    return res.success;
  }, []);
  const add = async (account: Account, token: string) => apply(await appApi.addAccount(account, token));
  const remove = async (a: Account) => apply(await appApi.removeAccount(a.host, a.username));
  /** Takes a list already saved another way (GitHub sign-in). */
  const adopt = (list: Account[]) => apply({ success: true, data: list });
  return { accounts, status: useAccountStatus(accounts), helper, error, add, remove, adopt };
}

export type AccountsModel = ReturnType<typeof useAccountsModel>;
