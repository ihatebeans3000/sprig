// Above the file tree: what the change marks compare with. "Last commit", or the branch this one started from
// (develop, origin/develop): clicking that again opens a menu to pick another branch.
import { Icon } from "@/components/Icon";
import { useContextMenu, type MenuEntry } from "@/context/MenuContext";
import { useFilesCompare } from "@/context/FilesCompareContext";
import { useRepo } from "@/context/RepoContext";
import { shortenOid } from "@/lib/format";
import type { Branch } from "@/lib/types";

const COMMON_BASES = new Set(["develop", "main", "master"]);

/** Local branches other than the current one, and develop / main / master on the remotes. */
function candidates(branches: Branch[], current: string | null): string[] {
  const local = branches.filter((b) => !b.remote && b.name !== current).map((b) => b.name);
  const remote = branches.filter((b) => b.remote && COMMON_BASES.has(b.name.slice(b.name.indexOf("/") + 1))).map((b) => b.name);
  return [...remote, ...local];
}

function useBaseMenu() {
  const { openMenu } = useContextMenu();
  const { data } = useRepo();
  const { start, picked, pickBase } = useFilesCompare();
  return (e: React.MouseEvent) => {
    const inUse = (name: string) => (name === start?.base ? { hint: "In use" } : {});
    const items: MenuEntry[] = candidates(data.branches, data.status?.head.branch ?? null).map((name) => ({ label: name, run: () => pickBase(name), ...inUse(name) }));
    openMenu(e, [{ label: "Find it automatically", run: () => pickBase(null), ...(picked ? {} : { hint: "In use" }) }, "separator", ...items]);
  };
}

function branchTitle(base: string | null, oid: string | undefined): string {
  if (!base || !oid) return "Mark what this branch changed since it started from its base branch";
  return `Marks what this branch changed since it left ${base} at ${shortenOid(oid)}. Click to compare with another branch.`;
}

export function CompareBar() {
  const { mode, start, error, picked, setMode } = useFilesCompare();
  const openBaseMenu = useBaseMenu();
  const isBranch = mode === "branch";
  const seg = (isOn: boolean) => (isOn ? "seg seg--active" : "seg");
  return (
    <div className="files-compare">
      <span className="files-compare__label">Since</span>
      <div className="segs files-compare__segs" role="radiogroup" aria-label="Mark changes since">
        <button role="radio" aria-checked={!isBranch} className={seg(!isBranch)} onClick={() => setMode("commit")}>Last commit</button>
        <button role="radio" aria-checked={isBranch} className={`${seg(isBranch)} files-compare__base`} title={branchTitle(start?.base ?? null, start?.oid)}
          onClick={(e) => (isBranch ? openBaseMenu(e) : setMode("branch"))}>
          <span className="files-compare__name">{start?.base ?? picked ?? "Branch start"}</span>
          {isBranch && <Icon name="chevron" size={12} />}
        </button>
      </div>
      {isBranch && error && <p className="files-compare__error" role="status">{error} Showing changes since the last commit.</p>}
    </div>
  );
}
