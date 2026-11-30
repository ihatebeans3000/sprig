// Actions and right-click menu for the changed-file list.
import type { MenuEntry } from "@/context/MenuContext";
import { useRepo } from "@/context/RepoContext";
import { useCommitCommands } from "@/hooks/useCommitCommands";
import { useOperationCommands } from "@/hooks/useOperationCommands";
import { useWorkCommands } from "@/hooks/useWorkCommands";
import { listChangePaths } from "@/lib/api";
import { write } from "@/lib/apiWrite";
import { stageLocally, unstageLocally } from "@/lib/statusGuess";
import { IS_MAC } from "@/lib/shortcuts";
import type { FileChange } from "@/lib/types";

export interface FileActions {
  stage: (files: FileChange[]) => void;
  unstage: (files: FileChange[]) => void;
  discard: (files: FileChange[]) => void;
  stash: (files: FileChange[]) => void;
  useOurs: (files: FileChange[]) => void;
  useTheirs: (files: FileChange[]) => void;
}

/** Moves or reverts files. Stage and unstage move the rows at once (a guess the reload then confirms) and clear the selection. */
export function useFileActions(clearSelection: () => void): FileActions {
  const { repo, runTask, patchStatus } = useRepo();
  const work = useWorkCommands();
  const ops = useOperationCommands();
  const paths = (files: FileChange[]) => files.flatMap(listChangePaths);
  const resolveAll = async (files: FileChange[], side: "ours" | "theirs") => {
    for (const f of files) if (!(await ops.resolve(f.path, side))) return;
  };
  return {
    stage: (files) => { patchStatus((s) => stageLocally(s, files)); clearSelection(); void runTask("Staging", () => write.stagePaths(repo.root, paths(files))); },
    unstage: (files) => { patchStatus((s) => unstageLocally(s, files)); clearSelection(); void runTask("Unstaging", () => write.unstagePaths(repo.root, paths(files))); },
    discard: (files) => void work.discard(files).then((ok) => ok && clearSelection()),
    stash: (files) => void work.stashFiles(files).then((ok) => ok && clearSelection()),
    useOurs: (files) => void resolveAll(files, "ours"),
    useTheirs: (files) => void resolveAll(files, "theirs"),
  };
}

export type GroupKind = "conflicts" | "unstaged" | "staged";

function primaryItems(kind: GroupKind, a: FileActions, files: FileChange[]): MenuEntry[] {
  if (kind === "conflicts") {
    return [
      { label: "Use our version", run: () => a.useOurs(files) },
      { label: "Use their version", run: () => a.useTheirs(files) },
      { label: "Mark as resolved (stage)", run: () => a.stage(files) },
    ];
  }
  const stash = { label: files.length > 1 ? `Stash ${files.length} files…` : "Stash…", run: () => a.stash(files) };
  if (kind === "staged") return [{ label: "Unstage", run: () => a.unstage(files) }, stash];
  return [
    { label: "Stage", run: () => a.stage(files) },
    stash,
    { label: "Discard changes…", run: () => a.discard(files), danger: true },
  ];
}

/** Right-click menu for file and folder rows. Adds open and history items only for a single file. */
export function useFileMenuItems(actions: FileActions) {
  const work = useWorkCommands();
  const { copyText } = useCommitCommands();
  const { setHistoryTarget, setView } = useRepo();
  const single = (path: string): MenuEntry[] => [
    "separator",
    { label: "Open in editor", run: () => void work.openFile(path) },
    { label: IS_MAC ? "Reveal in Finder" : "Show in Explorer", run: () => void work.revealFile(path) },
    { label: "File history", run: () => { setHistoryTarget({ all: false, rev: null, path }); setView("history"); } },
    { label: "Copy path", run: () => void copyText(path, "the path") },
  ];
  return (kind: GroupKind, files: FileChange[], isSingle: boolean): MenuEntry[] => [
    ...primaryItems(kind, actions, files),
    ...(isSingle && files[0] ? single(files[0].path) : []),
  ];
}
