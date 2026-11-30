// "Add Account…" sheet: choose service → (open the token creation page) → paste → verify with the server → save.
// github.com can also sign in through the browser instead of a token (GitHubSignIn).
// The detail's "Replace token…" uses the same sheet with service, host and name fixed.
import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ProviderIcon } from "@/components/ProviderIcon";
import type { AccountsModel } from "@/components/settings/accounts/accountModel";
import { GitHubSignIn, useGitHubSignIn } from "@/components/settings/accounts/GitHubSignIn";
import { PROVIDERS, providerInfo, type AccountProvider } from "@/lib/accountProviders";
import { appApi } from "@/lib/apiApp";
import type { Account } from "@/lib/types";

const iconOf = (p: AccountProvider) => (p === "other" ? "git" : p);

/** While the sheet is open, Esc closes only the sheet (not the settings dialog too). */
function useSheetEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
}

function useDraft(model: AccountsModel, initial: Account | null, onDone: () => void) {
  const [provider, setProvider] = useState<AccountProvider>(initial?.provider ?? "gitlab");
  const [host, setHost] = useState(initial?.host ?? providerInfo("gitlab").defaultHost);
  const [username, setUsername] = useState(initial?.username ?? "");
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  const pick = (p: AccountProvider) => { setProvider(p); setHost(providerInfo(p).defaultHost); setError(null); };
  const connect = async () => {
    setBusy(true);
    const account: Account = { provider, host: host.trim(), username: username.trim() };
    const checked = provider === "other" ? null : await appApi.verifyAccount(account, token);
    if (checked && !checked.success) { setBusy(false); return setError(checked.error); }
    const ok = await model.add({ ...account, username: checked?.success ? checked.data.username : account.username }, token);
    setBusy(false);
    if (ok) onDone();
  };
  return { provider, pick, host, setHost, username, setUsername, token, setToken, error: error ?? model.error, isBusy, connect };
}

export function AddAccountSheet({ model, initial, onClose }: { model: AccountsModel; initial: Account | null; onClose: () => void }) {
  const d = useDraft(model, initial, onClose);
  const signIn = useGitHubSignIn((list) => { model.adopt(list); onClose(); });
  // Left out when replacing a token (initial): signing in as someone else wouldn't change that account but add another one.
  const canSignIn = !initial && d.provider === "github" && d.host.trim() === "github.com";
  const isWaiting = canSignIn && signIn.state.step === "waiting";
  useSheetEscape(onClose);
  return (
    <div className="sheet-backdrop" onMouseDown={onClose}>
      <div className="sheet" role="dialog" aria-label={initial ? "Replace token" : "Add account"} onMouseDown={(e) => e.stopPropagation()}>
        <h3 className="sheet__title">{initial ? `Replace token for ${initial.username}` : "Add Account"}</h3>
        {!initial && !isWaiting && <ProviderList value={d.provider} onPick={(p) => { signIn.cancel(); d.pick(p); }} />}
        {canSignIn && <GitHubSignIn signIn={signIn} />}
        {isWaiting ? <div className="sheet__buttons"><button className="btn" onClick={onClose}>Cancel</button></div> : <TokenForm d={d} initial={initial} onClose={onClose} />}
      </div>
    </div>
  );
}

/** Connect with a token: field, token creation guide, error, buttons. */
function TokenForm({ d, initial, onClose }: { d: ReturnType<typeof useDraft>; initial: Account | null; onClose: () => void }) {
  const info = providerInfo(d.provider);
  return (
    <>
      <SheetFields d={d} isLocked={!!initial} needsUsername={info.needsUsername} />
      <TokenHelp help={info.tokenHelp} url={d.host.trim() ? info.tokenUrl(d.host.trim()) : null} />
      {d.error && <p className="pref__error">{d.error}</p>}
      <SheetButtons d={d} isReplacing={!!initial} needsUsername={info.needsUsername} onClose={onClose} />
    </>
  );
}

function SheetButtons({ d, isReplacing, needsUsername, onClose }: { d: ReturnType<typeof useDraft>; isReplacing: boolean; needsUsername: boolean; onClose: () => void }) {
  const isReady = !d.isBusy && !!d.host.trim() && (!needsUsername || !!d.username.trim());
  return (
    <div className="sheet__buttons">
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn btn--primary" disabled={!isReady} onClick={() => void d.connect()}>
        {d.isBusy ? "Checking…" : isReplacing ? "Save Token" : "Connect"}
      </button>
    </div>
  );
}

function ProviderList({ value, onPick }: { value: AccountProvider; onPick: (p: AccountProvider) => void }) {
  return (
    <div className="sheet__providers" role="radiogroup" aria-label="Service">
      {PROVIDERS.map((p) => (
        <button key={p.id} role="radio" aria-checked={value === p.id} className={value === p.id ? "sheet__provider sheet__provider--active" : "sheet__provider"} onClick={() => onPick(p.id)}>
          <ProviderIcon provider={iconOf(p.id)} size={20} /><span>{p.label}</span>
        </button>
      ))}
    </div>
  );
}

function SheetFields({ d, isLocked, needsUsername }: { d: ReturnType<typeof useDraft>; isLocked: boolean; needsUsername: boolean }) {
  return (
    <div className="sheet__fields">
      <label className="field"><span className="field__label">Server</span>
        <input className="input" value={d.host} disabled={isLocked} placeholder="gitlab.example.com" spellCheck={false} onChange={(e) => d.setHost(e.target.value)} />
      </label>
      {(needsUsername || isLocked) && (
        <label className="field"><span className="field__label">User name</span>
          <input className="input" value={d.username} disabled={isLocked} spellCheck={false} onChange={(e) => d.setUsername(e.target.value)} />
        </label>
      )}
      <label className="field"><span className="field__label">Token</span>
        <input className="input" type="password" autoFocus autoComplete="off" value={d.token} placeholder="Leave empty to use the token git already has" onChange={(e) => d.setToken(e.target.value)} />
      </label>
    </div>
  );
}

function TokenHelp({ help, url }: { help: string; url: string | null }) {
  return (
    <p className="sheet__help">
      {help}{" "}
      {url && <button className="link" onClick={() => void openUrl(url)}>Create a token in the browser</button>}
    </p>
  );
}
