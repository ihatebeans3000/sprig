// Files view header: folder/name, change status, at a commit that commit and "Back to working tree", "Edited" if edited,
// tabs (content, history, blame), save (⌘S), open in editor.
import { useFiles, type FileTab } from "@/context/FilesContext";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { Icon } from "@/components/Icon";
import { appApi } from "@/lib/apiApp";
import { labelOfKind, shortenOid } from "@/lib/format";
import { isSvgPath } from "@/lib/images";
import { keyLabel } from "@/lib/shortcuts";
import type { FileContent } from "@/lib/types";

const TABS: { id: FileTab; label: string }[] = [{ id: "content", label: "Content" }, { id: "history", label: "History" }, { id: "blame", label: "Blame" }];
const SVG_TABS: { id: FileTab; label: string }[] = [{ id: "content", label: "Content" }, { id: "preview", label: "Preview" }, ...TABS.slice(1)];

function TabSwitch({ path }: { path: string }) {
  const { tab, setTab } = useFiles();
  return (
    <div className="segs" role="tablist" aria-label="File view">
      {(isSvgPath(path) ? SVG_TABS : TABS).map((t) => (
        <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "seg seg--active" : "seg"} onClick={() => setTab(t.id)}>{t.label}</button>
      ))}
    </div>
  );
}

function OpenInEditor({ path }: { path: string }) {
  const { repo, notifyError } = useRepo();
  const { settings } = useSettings();
  const editor = settings.editorCommand.trim();
  const open = () => void appApi.openFile(repo.root, path, editor).then((r) => !r.success && notifyError(r.error));
  return <button className="btn btn--small" onClick={open} title={editor ? `Open in ${editor}` : "Open in the default app"}>{editor ? `Open in ${editor}` : "Open"}</button>;
}

/** Back button (⌘[) after entering a definition via ⌘+click. */
function BackButton() {
  const { canGoBack, goBack } = useFiles();
  if (!canGoBack) return null;
  return <button className="icon-btn filebar__back" onClick={goBack} title={`Go back (${keyLabel("go_back")})`} aria-label="Go back" data-keys={keyLabel("go_back")}><Icon name="chevron" size={14} /></button>;
}

interface FileHeaderProps {
  path: string;
  /** package:… name for files outside the repository (read-only, no history or blame). */
  label: string | null;
  rev: string | null;
  content: FileContent | null;
  isDirty: boolean;
  onSave: () => void;
}

/** Path (package:… name outside the repository) followed by the "read-only" marker. */
function PathLabel({ path, label }: { path: string; label: string | null }) {
  const shown = label ?? path;
  const cut = shown.lastIndexOf("/");
  return (
    <>
      <span className="filebar__path" title={label ? path : shown}>{cut > 0 && <span className="filebar__dir">{shown.slice(0, cut + 1)}</span>}{shown.slice(cut + 1)}</span>
      {label && <span className="filebar__ro" title="Outside this repository (a package or the SDK). View only.">read-only</span>}
    </>
  );
}

export function FileHeader({ path, label, rev, content, isDirty, onSave }: FileHeaderProps) {
  const { data } = useRepo();
  const { browseAt } = useFiles();
  const change = rev || label ? undefined : [...(data.status?.conflicted ?? []), ...(data.status?.unstaged ?? []), ...(data.status?.staged ?? [])].find((f) => f.path === path);
  const canSave = !rev && !label && !!content?.isEditable;
  return (
    <div className="filebar">
      <BackButton />
      <PathLabel path={path} label={label} />
      {change && <span className={`filebar__state k-${change.kind}`}>{labelOfKind(change.kind)}</span>}
      {rev && <span className="filebar__rev">at {shortenOid(rev)} <button className="link-btn" onClick={() => browseAt(null)}>Back to working tree</button></span>}
      {isDirty && <span className="filebar__dirty">Edited</span>}
      <span className="filebar__gap" />
      {!label && <TabSwitch path={path} />}
      {canSave && <button className="btn btn--small btn--primary" disabled={!isDirty} onClick={onSave}>Save <kbd className="kbd kbd--on-primary">{keyLabel("toggle_sidebar")}</kbd></button>}
      {!rev && !label && <OpenInEditor path={path} />}
    </div>
  );
}
