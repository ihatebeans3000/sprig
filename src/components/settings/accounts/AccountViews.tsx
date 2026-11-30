// Account list and detail, like macOS Settings. Clicking a row opens its detail; "Add Account…" at the bottom right adds a new one.
import { openUrl } from "@tauri-apps/plugin-opener";
import { Icon } from "@/components/Icon";
import { ProviderIcon } from "@/components/ProviderIcon";
import { accountKey, type AccountStatus, type AccountsModel } from "@/components/settings/accounts/accountModel";
import { useDialogs } from "@/context/DialogContext";
import { providerInfo } from "@/lib/accountProviders";
import { initialsOf } from "@/lib/avatar";
import type { Account } from "@/lib/types";

const iconOf = (a: Account) => (a.provider === "other" ? "git" : a.provider);
const displayName = (a: Account, s?: AccountStatus) => (s?.state === "ok" && s.profile.name) || a.username;

export function AccountAvatar({ account, status, size }: { account: Account; status?: AccountStatus; size: number }) {
  const picture = status?.state === "ok" ? status.profile.avatar : null;
  return (
    <span className="acct-avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}>
      {picture ? <img src={picture} alt="" /> : initialsOf(displayName(account, status))}
    </span>
  );
}

function Subtitle({ account, status }: { account: Account; status?: AccountStatus }) {
  if (status?.state === "error") return <span className="acct-row__bad">Not connected · {account.host}</span>;
  if (status?.state === "checking") return <span>Checking {account.host}…</span>;
  return <span>{account.username} · {account.host}</span>;
}

export function AccountList({ model, onOpen, onAdd }: { model: AccountsModel; onOpen: (a: Account) => void; onAdd: () => void }) {
  return (
    <>
      {model.accounts.length > 0 && (
        <div className="acct-list">
          {model.accounts.map((a) => <AccountRow key={accountKey(a)} account={a} status={model.status[accountKey(a)]} onOpen={() => onOpen(a)} />)}
        </div>
      )}
      <div className="acct-actions"><button className="btn" onClick={onAdd}>Add Account…</button></div>
    </>
  );
}

function AccountRow({ account: a, status, onOpen }: { account: Account; status?: AccountStatus; onOpen: () => void }) {
  return (
    <button className="acct-row" onClick={onOpen}>
      <AccountAvatar account={a} status={status} size={36} />
      <span className="acct-row__text">
        <span className="acct-row__name">{displayName(a, status)} <ProviderIcon provider={iconOf(a)} size={12} /></span>
        <span className="acct-row__sub"><Subtitle account={a} status={status} /></span>
      </span>
      <Icon name="chevron" size={14} />
    </button>
  );
}

function profileUrl(a: Account): string | null {
  if (a.provider === "bitbucket") return `https://bitbucket.org/${a.username}/`;
  return a.provider === "other" ? null : `https://${a.host}/${a.username}`;
}

interface DetailProps {
  account: Account;
  model: AccountsModel;
  onBack: () => void;
  onUpdateToken: (a: Account) => void;
}

export function AccountDetail({ account, model, onBack, onUpdateToken }: DetailProps) {
  const { confirm } = useDialogs();
  const status = model.status[accountKey(account)];
  const url = profileUrl(account);
  const remove = async () => {
    const ok = await confirm({ title: `Remove ${account.username} on ${account.host}?`, message: "The token is also removed from the keychain, so git over HTTPS will ask again.", confirmLabel: "Remove Account", danger: true });
    if (ok && (await model.remove(account))) onBack();
  };
  return (
    <section className="acct-detail">
      <button className="acct-back" onClick={onBack}><Icon name="chevron" size={14} /> Accounts</button>
      <div className="acct-detail__head">
        <AccountAvatar account={account} status={status} size={64} />
        <div className="acct-detail__name">{displayName(account, status)}</div>
        <div className="acct-detail__sub"><ProviderIcon provider={iconOf(account)} size={13} /> {providerInfo(account.provider).label} · {account.username} · {account.host}</div>
      </div>
      <DetailRows status={status} url={url} onUpdate={() => onUpdateToken(account)} onRemove={() => void remove()} />
    </section>
  );
}

function DetailRows({ status, url, onUpdate, onRemove }: { status?: AccountStatus; url: string | null; onUpdate: () => void; onRemove: () => void }) {
  const state = !status ? "Saved for git over HTTPS (not checked)" : status.state === "ok" ? "Connected" : status.state === "checking" ? "Checking…" : status.error;
  return (
    <>
      <div className="acct-list">
        <div className="acct-line"><span>Status</span><span className={status?.state === "error" ? "acct-row__bad" : status?.state === "ok" ? "account__ok" : "muted"}>{state}</span></div>
        {url && <button className="acct-line acct-line--link" onClick={() => void openUrl(url)}><span>Profile</span><span className="muted">{url.replace(/^https:\/\//, "")} <Icon name="open" size={12} /></span></button>}
        <button className="acct-line acct-line--link" onClick={onUpdate}><span>Token</span><span className="muted">Replace token… <Icon name="chevron" size={12} /></span></button>
      </div>
      <div className="acct-actions"><button className="btn btn--danger-ghost" onClick={onRemove}>Remove Account…</button></div>
    </>
  );
}
