// Clone dialog: type an address or pick from a connected account's repositories, target folder (pick), folder name (guessed from the address), submodules.
// While running: phase, percentage and cancel.
// When done, passes the path to onCloned (opens in a new tab). Enter clones, Esc closes (not while running).
import { useEffect, useState } from "react";
import { AccountRepoPicker } from "@/components/CloneFromAccount";
import { useSettings } from "@/context/SettingsContext";
import { useCloneJob, type CloneJob, type CloneRequest } from "@/hooks/useCloneJob";
import { api } from "@/lib/api";
import { appApi } from "@/lib/apiApp";
import { hostOfUrl, joinPath, parentOf, repoNameFromUrl } from "@/lib/cloneUrl";
import type { Account } from "@/lib/types";

/** Default target folder: the last clone location, else the parent folder of the most recent repository. */
function useDefaultParent(setParent: (p: string) => void) {
  const { settings } = useSettings();
  useEffect(() => {
    if (settings.cloneFolder) return setParent(settings.cloneFolder);
    void api.fetchRecentRepos().then((res) => res.success && res.data[0] && setParent(parentOf(res.data[0])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

function useCloneForm() {
  const [form, setForm] = useState<CloneRequest>({ url: "", parent: "", name: "", submodules: true });
  const [isNameEdited, setNameEdited] = useState(false);
  const set = (part: Partial<CloneRequest>) => setForm((f) => ({ ...f, ...part }));
  useDefaultParent((parent) => set({ parent }));
  const changeUrl = (url: string) => set(isNameEdited ? { url } : { url, name: repoNameFromUrl(url) });
  const changeName = (name: string) => { set({ name }); setNameEdited(name.trim() !== ""); };
  const choose = async () => {
    const res = await api.pickFolder();
    if (res.success && typeof res.data === "string") set({ parent: res.data });
  };
  const isReady = !!form.url.trim() && !!form.parent.trim() && !!form.name.trim();
  return { form, set, changeUrl, changeName, choose, isReady };
}

/** Says the clone uses the account registered for the address's host, if any. SSH addresses use the SSH key. */
function SignInHint({ url }: { url: string }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  useEffect(() => { void appApi.fetchAccounts().then((r) => r.success && setAccounts(r.data)); }, []);
  const host = hostOfUrl(url);
  if (!host) return null;
  if (/^[\w.-]+@/.test(url.trim()) || url.trim().startsWith("ssh://")) return <p className="clone__hint">Signs in with your SSH key.</p>;
  const account = accounts.find((a) => a.host.toLowerCase() === host);
  return account ? <p className="clone__hint">Signs in as {account.username} on {account.host}.</p> : null;
}

function JobStatus({ job }: { job: CloneJob }) {
  if (job.phase === "failed") return <p className="clone__error" role="alert">{job.error}</p>;
  if (job.phase !== "running") return null;
  const { progress } = job;
  const percent = progress?.percent ?? null;
  return (
    <div className="clone__progress" role="status" aria-live="polite">
      <div className="clone__status"><span>{progress?.phase ?? progress?.line ?? "Connecting…"}</span>{percent !== null && <span className="clone__pct">{percent}%</span>}</div>
      <div className="clone__bar"><span key={progress?.phase ?? ""} style={{ width: `${percent ?? 0}%` }} /></div>
    </div>
  );
}

interface CloneDialogProps {
  onClose: () => void;
  onCloned: (path: string, request: CloneRequest) => void;
}

export function CloneDialog({ onClose, onCloned }: CloneDialogProps) {
  const f = useCloneForm();
  const { job, start, cancel } = useCloneJob(onCloned);
  const isRunning = job.phase === "running";
  const go = () => f.isReady && !isRunning && void start(f.form);
  useDialogKeys(isRunning ? () => undefined : onClose, go);
  return (
    <div className="overlay" onMouseDown={() => !isRunning && onClose()}>
      <div className="dialog dialog--wide" role="dialog" aria-modal="true" aria-label="Clone repository" onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="dialog__title">Clone repository</h2>
        <CloneFields f={f} isRunning={isRunning} />
        <JobStatus job={job} />
        <div className="dialog__buttons">
          <button className="btn" onClick={isRunning ? cancel : onClose}>{isRunning ? "Stop" : "Cancel"}</button>
          <button className="btn btn--primary" onClick={go} disabled={!f.isReady || isRunning}>{isRunning ? "Cloning…" : "Clone"}</button>
        </div>
      </div>
    </div>
  );
}

type CloneForm = ReturnType<typeof useCloneForm>;

type Source = "address" | "account";

/** Type an address / pick from an account. Switching clears the chosen address. */
function SourceSwitch({ source, onChange }: { source: Source; onChange: (s: Source) => void }) {
  const tab = (id: Source, label: string) => (
    <button type="button" role="tab" aria-selected={source === id} className={source === id ? "seg seg--active" : "seg"} onClick={() => onChange(id)}>{label}</button>
  );
  return <div className="segs clone__source" role="tablist" aria-label="Where to clone from">{tab("address", "Address")}{tab("account", "From an account")}</div>;
}

function CloneFields({ f, isRunning }: { f: CloneForm; isRunning: boolean }) {
  const [source, setSource] = useState<Source>("address");
  const switchTo = (s: Source) => { setSource(s); f.changeUrl(""); };
  return (
    <fieldset className="clone__fields" disabled={isRunning}>
      <SourceSwitch source={source} onChange={switchTo} />
      {source === "account" ? <AccountRepoPicker onPick={f.changeUrl} /> : <AddressField f={f} />}
      <LocationFields f={f} />
      <label className="check">
        <input type="checkbox" checked={f.form.submodules} onChange={(e) => f.set({ submodules: e.target.checked })} />
        Include submodules
      </label>
    </fieldset>
  );
}

function AddressField({ f }: { f: CloneForm }) {
  return (
    <label className="field">
      <span className="field__label">Repository address</span>
      <input className="input" value={f.form.url} onChange={(e) => f.changeUrl(e.target.value)} autoFocus spellCheck={false}
        placeholder="https://github.com/owner/repo.git or git@github.com:owner/repo.git" />
      <SignInHint url={f.form.url} />
    </label>
  );
}

/** Target folder (typed or picked), folder name, and the resulting path. */
function LocationFields({ f }: { f: CloneForm }) {
  return (
    <>
      <label className="field">
        <span className="field__label">Clone into</span>
        <span className="clone__row">
          <input className="input" value={f.form.parent} onChange={(e) => f.set({ parent: e.target.value })} spellCheck={false} placeholder="Choose a folder" />
          <button type="button" className="btn" onClick={() => void f.choose()}>Choose…</button>
        </span>
      </label>
      <label className="field">
        <span className="field__label">Folder name</span>
        <input className="input" value={f.form.name} onChange={(e) => f.changeName(e.target.value)} spellCheck={false} />
        {f.form.parent && f.form.name && <span className="clone__hint">{joinPath(f.form.parent, f.form.name.trim())}</span>}
      </label>
    </>
  );
}

/** Esc runs onEscape, Enter runs onEnter. Inside inputs too. */
function useDialogKeys(onEscape: () => void, onEnter: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onEscape(); }
      else if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); onEnter(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onEscape, onEnter]);
}
