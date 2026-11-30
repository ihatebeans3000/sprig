// The clone dialog's "From an account": pick an account, load its repository list, filter, and pick one.
// Picking passes the clone address to onPick (HTTPS by default, fetched with the saved token; "Use the SSH address" switches to SSH).
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { ProviderIcon } from "@/components/ProviderIcon";
import { filterRepos, useAccountRepos, useListableAccounts } from "@/hooks/useAccountRepos";
import { formatRelativeTime } from "@/lib/format";
import type { Provider } from "@/lib/provider";
import type { HostedRepo } from "@/lib/types";

function usePicker(onPick: (url: string) => void) {
  const accounts = useListableAccounts();
  const [accountAt, setAccountAt] = useState(0);
  const account = accounts?.[accountAt] ?? null;
  const { state: list, refresh } = useAccountRepos(account);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<HostedRepo | null>(null);
  const [useSsh, setUseSsh] = useState(false);
  const shown = list.phase === "ready" ? filterRepos(list.repos, query) : [];
  const choose = (repo: HostedRepo | null, ssh = useSsh) => { setPicked(repo); onPick(repo ? (ssh && repo.sshUrl) || repo.httpsUrl : ""); };
  const move = (step: number) => {
    const at = shown.findIndex((r) => r.fullName === picked?.fullName);
    const next = shown[Math.min(shown.length - 1, Math.max(0, at + step))];
    if (next) choose(next);
  };
  const pickAccount = (at: number) => { setAccountAt(at); setQuery(""); choose(null); };
  const toggleSsh = (on: boolean) => { setUseSsh(on); if (picked) choose(picked, on); };
  return { accounts, accountAt, pickAccount, list, refresh, query, setQuery, shown, picked, choose, move, useSsh, toggleSsh };
}

/** ↑↓ in the filter box moves the selected row in the list. */
function filterKeys(move: (step: number) => void) {
  return (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    move(e.key === "ArrowDown" ? 1 : -1);
  };
}

type Picker = ReturnType<typeof usePicker>;

export function AccountRepoPicker({ onPick }: { onPick: (url: string) => void }) {
  const p = usePicker(onPick);
  if (p.accounts === null) return <p className="clone__hint">Loading accounts…</p>;
  if (p.accounts.length === 0) return <p className="clone__note">Add a GitHub, GitLab, Gitea or Bitbucket account in Settings › Accounts to pick from its repositories.</p>;
  return (
    <div className="field">
      <AccountBar p={p} />
      <input className="input" value={p.query} placeholder="Filter repositories" autoFocus spellCheck={false}
        onChange={(e) => p.setQuery(e.target.value)} onKeyDown={filterKeys(p.move)} aria-label="Filter repositories" />
      <RepoListView p={p} />
      <span className="clone__row clone__row--between">
        <label className="check">
          <input type="checkbox" checked={p.useSsh} onChange={(e) => p.toggleSsh(e.target.checked)} />
          Use the SSH address
        </label>
        {p.picked && <span className="clone__hint" title="Address that will be cloned">{(p.useSsh && p.picked.sshUrl) || p.picked.httpsUrl}</span>}
      </span>
    </div>
  );
}

/** Account picker, repository count, reload. */
function AccountBar({ p }: { p: Picker }) {
  const account = p.accounts?.[p.accountAt];
  const count = p.list.phase === "ready" ? (p.query ? `${p.shown.length} of ${p.list.repos.length}` : `${p.list.repos.length} repositories`) : "";
  return (
    <div className="clone__account">
      {account && <ProviderIcon provider={account.provider as Provider} size={14} />}
      <select className="input select" value={p.accountAt} onChange={(e) => p.pickAccount(Number(e.target.value))} aria-label="Account">
        {p.accounts?.map((a, i) => <option key={`${a.host}|${a.username}`} value={i}>{a.username} · {a.host}</option>)}
      </select>
      <span className="clone__count">{count}</span>
      <button type="button" className="icon-btn" onClick={p.refresh} title="Load the list again" aria-label="Load the list again"><Icon name="fetch" size={14} /></button>
    </div>
  );
}

function RepoListView({ p }: { p: Picker }) {
  if (p.list.phase === "loading") return <div className="repo-list repo-list--empty">Loading repositories…</div>;
  if (p.list.phase === "failed") return <div className="repo-list repo-list--empty repo-list--error" role="alert">{p.list.error}</div>;
  if (p.shown.length === 0) return <div className="repo-list repo-list--empty">{p.query ? "No repositories match." : "This account has no repositories."}</div>;
  return (
    <div className="repo-list" role="listbox" aria-label="Repositories">
      {p.shown.map((r) => <RepoItem key={r.fullName} repo={r} isPicked={p.picked?.fullName === r.fullName} onPick={() => p.choose(r)} />)}
    </div>
  );
}

function RepoItem({ repo, isPicked, onPick }: { repo: HostedRepo; isPicked: boolean; onPick: () => void }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { if (isPicked) row.current?.scrollIntoView({ block: "nearest" }); }, [isPicked]);
  const cut = repo.fullName.lastIndexOf("/");
  const updated = repo.updatedAt ? Date.parse(repo.updatedAt) : NaN;
  return (
    <div ref={row} role="option" aria-selected={isPicked} className={isPicked ? "repo-item repo-item--picked" : "repo-item"} onClick={onPick}>
      <span className="repo-item__name"><span className="repo-item__owner">{repo.fullName.slice(0, cut + 1)}</span>{repo.fullName.slice(cut + 1)}</span>
      {repo.isPrivate && <span className="repo-item__tag">private</span>}
      <span className="repo-item__time">{Number.isNaN(updated) ? "" : formatRelativeTime(Math.floor(updated / 1000))}</span>
      {repo.description && <span className="repo-item__desc">{repo.description}</span>}
    </div>
  );
}
