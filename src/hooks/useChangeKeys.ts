// Keys in the changes view: ↑↓ move between files, ⇧↑↓ extend the selection, ⌘A selects the whole list,
// ↵, ⌘S or Space stage or unstage the selected files, ⌫, ⌘⇧D or ⌘⌫ discard unstaged ones (after asking) or unstage
// staged ones, ⌘D opens the external diff tool, ⌘C copies the full paths. Windows uses Ctrl. Afterwards the file after
// the selection is selected, so repeating walks down the list.
import { useEffect } from "react";
import { useRepo } from "@/context/RepoContext";
import { useCommandLayer } from "@/context/ShortcutContext";
import type { ChangeSelection } from "@/hooks/useChangeSelection";
import { useWorkCommands } from "@/hooks/useWorkCommands";
import { useCommitCommands } from "@/hooks/useCommitCommands";
import { listChangePaths } from "@/lib/api";
import { write } from "@/lib/apiWrite";
import { groupOf, neighborRow, selectionOf } from "@/lib/changeRows";
import { isAppKeyTarget, isPlainKey } from "@/lib/keyGuard";
import { IS_MAC } from "@/lib/shortcuts";
import { stageLocally, unstageLocally } from "@/lib/statusGuess";
import type { FileSelection, Status } from "@/lib/types";

/** The file to select once these leave their list: the one after the last, else the one before the first. */
function nextAfter(files: FileSelection[], status: Status): FileSelection | null {
  return selectionOf(neighborRow(files[files.length - 1], 1, true) ?? neighborRow(files[0], -1, true), status);
}

/** Moves the rows at once and selects the next file; git catches up behind (the reload fixes any wrong guess). */
function useStageToggle(sel: ChangeSelection) {
  const { repo, runTask, patchStatus } = useRepo();
  return async (files: FileSelection[], status: Status) => {
    const movable = files.filter((f) => f.file.kind !== "conflicted");
    if (movable.length === 0) return;
    const isStaged = movable[0].source === "staged";
    const changes = movable.map((f) => f.file);
    sel.set(nextAfter(movable, status));
    patchStatus((s) => (isStaged ? unstageLocally : stageLocally)(s, changes));
    const paths = changes.flatMap(listChangePaths);
    await runTask(isStaged ? "Unstaging" : "Staging", () => (isStaged ? write.unstagePaths : write.stagePaths)(repo.root, paths));
  };
}

/** ⌘A (Windows: Ctrl+A) outside text fields selects the current list. Text fields keep their own select-all. */
function useSelectAllKey(onSelectAll: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = IS_MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
      if (!mod || e.shiftKey || e.altKey || e.code !== "KeyA" || !isAppKeyTarget(e)) return;
      e.preventDefault();
      onSelectAll();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
}

/** Plain keys outside text fields and dialogs (Shift allowed). The handler returns true when it used the key. */
function useListKeys(handle: (e: KeyboardEvent) => boolean) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isAppKeyTarget(e) && isPlainKey(e, true) && handle(e)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
}

function useArrowAndSpace(status: Status | null, sel: ChangeSelection, toggle: ReturnType<typeof useStageToggle>) {
  useListKeys((e) => {
    if (!status) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const row = neighborRow(sel.current, e.key === "ArrowDown" ? 1 : -1, e.shiftKey);
      const next = selectionOf(row, status);
      row?.scrollIntoView({ block: "nearest" });
      if (next) (e.shiftKey ? sel.click(next, { shiftKey: true, metaKey: false, ctrlKey: false }) : sel.set(next));
      return true;
    }
    if (e.code !== "Space" || e.shiftKey || sel.count === 0 || e.target instanceof HTMLButtonElement) return false;
    void toggle(sel.inGroup(), status);
    return true;
  });
}

/** ⌘D: the external diff tool on the first selected file; ⌘C: the selected files' full paths. */
function useFileActions(sel: ChangeSelection) {
  const { repo, notifyError } = useRepo();
  const { copyText } = useCommitCommands();
  return {
    external_diff: () => {
      const first = sel.inGroup()[0];
      if (first) void write.openDifftool(repo.root, first.file.path, first.source === "staged").then((r) => !r.success && notifyError(r.error, "Can't open the diff tool"));
    },
    copy_selection: () => {
      const paths = sel.inGroup().map((f) => `${repo.root.replace(/[/\\]+$/, "")}/${f.file.path}`);
      if (paths.length) void copyText(paths.join("\n"), paths.length === 1 ? "the path" : `${paths.length} paths`);
    },
  };
}

export function useChangeKeys(status: Status | null, sel: ChangeSelection) {
  const work = useWorkCommands();
  const toggle = useStageToggle(sel);
  const remove = () => {
    const files = sel.inGroup();
    if (!status || files.length === 0) return;
    if (files[0].source === "staged") return void toggle(files, status);
    const next = nextAfter(files, status);
    const changes = files.map((f) => f.file).filter((f) => f.kind !== "conflicted");
    if (changes.length) void work.discard(changes).then((ok) => ok && sel.set(next));
  };
  const stageOrUnstage = () => { const files = sel.inGroup(); if (status && files.length) void toggle(files, status); };
  useCommandLayer({ delete: remove, stage_selected: stageOrUnstage, ...useFileActions(sel) }, sel.count > 0);
  useSelectAllKey(() => sel.selectAll(sel.current ? groupOf(sel.current.source) : "work"));
  useArrowAndSpace(status, sel, toggle);
}
