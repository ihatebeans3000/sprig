// Top bar: view switcher, remote actions, progress indicator, current branch, search and settings.
import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { useRepo } from "@/context/RepoContext";
import { useContextMenu } from "@/context/MenuContext";
import { useFlowMenuItems } from "@/components/flowMenu";
import { OpenInButton } from "@/components/OpenInMenu";
import { useBranchCommands } from "@/hooks/useBranchCommands";
import { useRemoteCommands } from "@/hooks/useRemoteCommands";
import { useWorkCommands } from "@/hooks/useWorkCommands";
import { shortenOid } from "@/lib/format";
import { IS_MAC, keyLabel } from "@/lib/shortcuts";
import type { HeadState } from "@/lib/types";

/** The running task's label, shown only once it has run for 0.3 s: quick tasks like stage and unstage don't flash
 *  a "Staging…" label or blink the buttons disabled. */
function useShownBusy(): string | null {
  const { busy } = useRepo();
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (!busy) return setShown(null);
    const timer = window.setTimeout(() => setShown(busy), 300);
    return () => window.clearTimeout(timer);
  }, [busy]);
  return shown;
}

interface ToolbarProps {
  onOpenPalette: () => void;
  onOpenSettings: () => void;
}

export function Toolbar({ onOpenPalette, onOpenSettings }: ToolbarProps) {
  const busy = useShownBusy();
  return (
    <header className="toolbar" data-tauri-drag-region>
      <RepoActions />
      <span className="toolbar__spacer" data-tauri-drag-region />
      {busy && <span className="busy" role="status"><span className="busy__dot" />{busy}…</span>}
      <HeadChip />
      <button className="searchbox" onClick={onOpenPalette} title={`Search everywhere (${keyLabel("search")})`}>
        <Icon name="search" size={14} /><span>Search</span><kbd className="kbd">{keyLabel("search")}</kbd>
      </button>
      <OpenInButton />
      <button className="icon-btn" onClick={onOpenSettings} title={`Settings (${keyLabel("settings")})`} aria-label="Settings" data-keys={keyLabel("settings")}>
        <Icon name="settings" />
      </button>
    </header>
  );
}

interface ToolProps {
  icon: IconName;
  label: string;
  shortcut: string;
  badge?: string;
  disabled: boolean;
  /** Said in the tooltip after the shortcut, like what ⌥-click does. */
  hint?: string;
  onClick: (e: React.MouseEvent) => void;
}

function Tool({ icon, label, shortcut, badge, disabled, hint, onClick }: ToolProps) {
  const title = `${label} (${keyLabel(shortcut)})${hint ? ` · ${hint}` : ""}`;
  return (
    <button className="tool" disabled={disabled} onClick={onClick} title={title} data-keys={keyLabel(shortcut)}>
      <Icon name={icon} size={15} />
      <span>{label}</span>
      {badge && <span className="tool__badge">{badge}</span>}
    </button>
  );
}

/** When each button is disabled: no remote, a task running, or before the first commit. */
function useToolState() {
  const { data } = useRepo();
  const busy = useShownBusy();
  const head = data.status?.head;
  const isBusy = !!busy || !head;
  const noRemote = data.remotes.length === 0;
  return { head, isBusy, noRemote };
}

/** ⌥-click (Alt-click) opens the options dialog even when Settings says not to ask. */
const OPTIONS_HINT = `${IS_MAC ? "⌥" : "Alt+"}click for options`;

function RepoActions() {
  const remote = useRemoteCommands();
  const work = useWorkCommands();
  const { newBranch } = useBranchCommands();
  const { head, isBusy, noRemote } = useToolState();
  return (
    <div className="tools">
      <Tool icon="fetch" label="Fetch" shortcut="fetch" disabled={isBusy || noRemote} onClick={() => void remote.fetchAll()} />
      <Tool icon="pull" label="Pull" shortcut="pull" badge={head?.behind ? String(head.behind) : undefined} hint={OPTIONS_HINT}
        disabled={isBusy || noRemote || !head?.upstream} onClick={(e) => void (e.altKey ? remote.pullAsking() : remote.pull())} />
      <Tool icon="push" label="Push" shortcut="push" badge={head?.ahead ? String(head.ahead) : undefined} hint={OPTIONS_HINT}
        disabled={isBusy || noRemote || !!head?.detached || !!head?.unborn} onClick={(e) => void (e.altKey ? remote.pushAsking() : remote.push())} />
      <Tool icon="stash" label="Stash" shortcut="stash" disabled={isBusy || !!head?.unborn} onClick={() => void work.saveStash()} />
      <Tool icon="branch" label="Branch" shortcut="new_branch" disabled={isBusy || !!head?.unborn}
        onClick={() => void newBranch(null, head?.branch ?? "HEAD")} />
      <FlowTool disabled={isBusy} />
    </div>
  );
}

/** Shown once Git Flow is set up in this repository (setting it up is in the palette, the Repository menu and Branches). */
function FlowTool({ disabled }: { disabled: boolean }) {
  const { data } = useRepo();
  const { openMenu } = useContextMenu();
  const items = useFlowMenuItems();
  if (!data.flow) return null;
  return (
    <button className="tool" disabled={disabled} onClick={(e) => openMenu(e, items)} title="Start or finish a feature, release or hotfix">
      <Icon name="flow" size={15} />
      <span>Git Flow</span>
    </button>
  );
}

function headLabel(head: HeadState): string {
  if (head.detached) return `Detached at ${shortenOid(head.oid ?? "")}`;
  return head.branch ?? "";
}

function HeadChip() {
  const { data } = useRepo();
  const head = data.status?.head;
  if (!head) return null;
  const ab = [head.ahead > 0 && `↑${head.ahead}`, head.behind > 0 && `↓${head.behind}`].filter(Boolean).join(" ");
  return (
    <div className="head-chip" title={head.upstream ? `Tracking ${head.upstream}` : "No upstream branch"}>
      <Icon name="branch" size={14} />
      <span className="head-chip__branch">{headLabel(head)}</span>
      {ab && <span className="head-chip__ab">{ab}</span>}
      {head.unborn && <span className="muted">No commits yet</span>}
    </div>
  );
}
