// Settings > Accounts: commit author (global, this repository), hosting account connections, author avatars.
import { useEffect, useState } from "react";
import { useAccountsModel } from "@/components/settings/accounts/accountModel";
import { AccountDetail, AccountList } from "@/components/settings/accounts/AccountViews";
import { AddAccountSheet } from "@/components/settings/accounts/AddAccountSheet";
import { Row, Select, useSettingPatch } from "@/components/settings/fields";
import { api } from "@/lib/api";
import { write } from "@/lib/apiWrite";
import type { Account, Identity, Settings } from "@/lib/types";

/** List ↔ detail (switches in place, like macOS Settings). The sheet is for a new account or replacing a token. */
export function AccountsTab({ repoRoot }: { repoRoot: string | null }) {
  const model = useAccountsModel();
  const [detail, setDetail] = useState<Account | null>(null);
  const [sheet, setSheet] = useState<{ initial: Account | null } | null>(null);
  const sheetView = sheet && <AddAccountSheet model={model} initial={sheet.initial} onClose={() => setSheet(null)} />;
  if (detail) {
    return <>{sheetView}<AccountDetail account={detail} model={model} onBack={() => setDetail(null)} onUpdateToken={(a) => setSheet({ initial: a })} /></>;
  }
  return (
    <section>
      <h2 className="settings__title">Accounts</h2>
      <AccountList model={model} onOpen={setDetail} onAdd={() => setSheet({ initial: null })} />
      <KeychainNote helper={model.helper} />
      <AuthorSections repoRoot={repoRoot} />
      {sheetView}
    </section>
  );
}

function AuthorSections({ repoRoot }: { repoRoot: string | null }) {
  return (
    <>
      <h3 className="settings__subtitle">Commit author</h3>
      <IdentityForm repoRoot={null} scope="global" title="Everywhere" help="Saved in your global git config." />
      {repoRoot && <IdentityForm repoRoot={repoRoot} scope="local" title="This repository only" help="Leave empty to use the global name and email." />}
      <h3 className="settings__subtitle">Author pictures</h3>
      <AuthorPicturesRow />
    </>
  );
}

function KeychainNote({ helper }: { helper: string | null }) {
  if (helper === "") return <p className="pref__error">No credential helper is set up, so git can't remember tokens. Install Git Credential Manager or set credential.helper.</p>;
  return <p className="pref__help">Tokens stay in the system keychain through git's credential helper{helper ? ` (${helper})` : ""}, so git push and fetch use them too. Sprig keeps only the server and user name.</p>;
}

/** Author avatars: the picture registered on the repository's remote, then Gravatar, then GitHub by email; or initials only. */
function AuthorPicturesRow() {
  const { settings, patch } = useSettingPatch();
  return (
    <Row label="Show author pictures from" help="The picture registered on the repository's own remote (GitLab by author name, GitHub by the commit's account, using the tokens above), then a Gravatar picture, then GitHub by commit email, which draws a pattern for people without a picture. Gravatar gets a hash of the email, GitHub the email itself. Initials only sends nothing.">
      <Select<Settings["authorPictures"]> value={settings.authorPictures} label="Author pictures" onChange={(authorPictures) => void patch({ authorPictures })}
        options={[{ value: "gravatar", label: "Remote, Gravatar, then GitHub" }, { value: "initials", label: "Initials only" }]} />
    </Row>
  );
}

interface IdentityFormProps {
  repoRoot: string | null;
  scope: "global" | "local";
  title: string;
  help: string;
}

function useIdentity(repoRoot: string | null, scope: "global" | "local") {
  const [saved, setSaved] = useState<Identity>({ name: "", email: "" });
  const [draft, setDraft] = useState<Identity>({ name: "", email: "" });
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    void api.fetchIdentity(repoRoot, scope).then((res) => {
      const value = res.success ? res.data : { name: "", email: "" };
      setSaved(value);
      setDraft(value);
    });
  }, [repoRoot, scope]);
  const save = async () => {
    const res = await write.setIdentity(repoRoot, scope, { name: draft.name.trim(), email: draft.email.trim() });
    setNote(res.success ? "Saved." : res.error);
    if (res.success) setSaved(draft);
  };
  return { draft, setDraft, isDirty: draft.name !== saved.name || draft.email !== saved.email, save, note };
}

function IdentityForm({ repoRoot, scope, title, help }: IdentityFormProps) {
  const { draft, setDraft, isDirty, save, note } = useIdentity(repoRoot, scope);
  return (
    <div className="card">
      <div className="card__head"><span>{title}</span><span className="pref__help">{help}</span></div>
      <div className="card__grid">
        <input className="input" placeholder="Name" aria-label={`${title} name`} value={draft.name} spellCheck={false}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <input className="input" placeholder="Email" aria-label={`${title} email`} value={draft.email} spellCheck={false}
          onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
        <button className="btn" disabled={!isDirty} onClick={() => void save()}>Save</button>
      </div>
      {note && <p className={note === "Saved." ? "pref__help" : "pref__error"}>{note}</p>}
    </div>
  );
}
