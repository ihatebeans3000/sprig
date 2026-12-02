// Sidebar list of submodules: its state at a glance, double-click opens it in Sprig (or sets it up when it isn't yet),
// right-click for update, reveal, copy address, remove.
import { indentOf } from "@/components/BranchTree";
import { Icon } from "@/components/Icon";
import { useContextMenu } from "@/context/MenuContext";
import { useRepo } from "@/context/RepoContext";
import { useCommitCommands } from "@/hooks/useCommitCommands";
import { useSubmoduleCommands } from "@/hooks/submoduleFlows";
import { appApi } from "@/lib/apiApp";
import { shortenOid } from "@/lib/format";
import { IS_MAC } from "@/lib/shortcuts";
import type { Submodule } from "@/lib/types";

const STATE_TEXT: Record<Submodule["state"], string> = { ok: "", moved: "moved", uninitialized: "not set up", conflict: "conflict" };

function metaOf(s: Submodule): string {
  const parts = [STATE_TEXT[s.state], s.hasChanges ? "changes" : ""].filter(Boolean);
  return parts.length ? parts.join(", ") : shortenOid(s.recorded);
}

function titleOf(s: Submodule): string {
  const where = s.state === "moved" && s.current ? `\nChecked out ${shortenOid(s.current)}; this repository records ${shortenOid(s.recorded)}.` : "";
  const changes = s.hasChanges ? "\nHas uncommitted changes inside." : "";
  const action = s.state === "uninitialized" ? "Double-click to set it up (clone it)." : "Double-click to open it in Sprig.";
  return `${s.path}\n${s.url}${where}${changes}\n${action}`;
}

const pathIn = (root: string, path: string) => `${root.replace(/[/\\]+$/, "")}/${path}`;

function useSubmoduleMenu() {
  const { openMenu } = useContextMenu();
  const { repo, openRepo, notifyError } = useRepo();
  const cmds = useSubmoduleCommands();
  const { copyText } = useCommitCommands();
  const report = (p: Promise<{ success: boolean; error?: string }>) => void p.then((r) => !r.success && r.error && notifyError(r.error));
  return (e: React.MouseEvent, s: Submodule) => {
    const isSetUp = s.state !== "uninitialized";
    openMenu(e, [
      { label: "Open in Sprig", run: () => openRepo(pathIn(repo.root, s.path)), disabled: !isSetUp },
      { label: isSetUp ? "Update (check out the recorded commit)" : "Set up (clone it)", run: () => void cmds.update(s) },
      { label: IS_MAC ? "Reveal in Finder" : "Show in Explorer", run: () => report(appApi.revealFile(repo.root, s.path)), disabled: !isSetUp },
      { label: "Copy address", run: () => void copyText(s.url, "the address") },
      "separator",
      { label: "Remove…", run: () => void cmds.remove(s), danger: true },
    ]);
  };
}

function SubmoduleRow({ sub }: { sub: Submodule }) {
  const { repo, openRepo } = useRepo();
  const cmds = useSubmoduleCommands();
  const openMenu = useSubmoduleMenu();
  const needsLook = sub.state !== "ok" || sub.hasChanges;
  const open = () => (sub.state === "uninitialized" ? void cmds.update(sub) : openRepo(pathIn(repo.root, sub.path)));
  return (
    <div className="side-row" style={{ paddingLeft: indentOf(0) + 16 }} title={titleOf(sub)} onDoubleClick={open} onContextMenu={(e) => openMenu(e, sub)}>
      <Icon name="repo" size={14} />
      <span className="side-row__name">{sub.path}</span>
      <span className={needsLook ? "side-row__meta side-row__meta--note" : "side-row__meta"}>{metaOf(sub)}</span>
    </div>
  );
}

export function SubmoduleList({ submodules }: { submodules: Submodule[] }) {
  return <>{submodules.map((s) => <SubmoduleRow key={s.path} sub={s} />)}</>;
}
