// Keys in the changes view: ↑↓ move between changed files, Space stages or unstages the selected file,
// ⌘↵ stages it, ⌘⌫ unstages a staged file or discards an unstaged one (after asking). Windows uses Ctrl.
// Afterwards the next file in the same group is selected, so repeating the key walks down the list.
import { useEffect } from "react";
import { useRepo } from "@/context/RepoContext";
import { useCommandLayer } from "@/context/ShortcutContext";
import { useWorkCommands } from "@/hooks/useWorkCommands";
import { listChangePaths } from "@/lib/api";
import { write } from "@/lib/apiWrite";
import { isAppKeyTarget, isPlainKey } from "@/lib/keyGuard";
import { stageLocally, unstageLocally } from "@/lib/statusGuess";
import type { DiffSource, FileSelection, Status } from "@/lib/types";

/** Rows in display order (folders that are collapsed hide their files). */
function rows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(".changes__lists .file[data-path]")];
}

/** The row `step` away from the selection. sameSource: only rows of the same group. */
function neighbor(sel: FileSelection | null, step: 1 | -1, sameSource = false): HTMLElement | null {
  const all = rows().filter((r) => !sameSource || r.dataset.source === sel?.source);
  const at = all.findIndex((r) => r.dataset.path === sel?.file.path && r.dataset.source === sel?.source);
  if (at < 0) return sameSource ? null : all[step > 0 ? 0 : all.length - 1] ?? null;
  return all[at + step] ?? null;
}

function selectionOf(row: HTMLElement | null, status: Status): FileSelection | null {
  const source = row?.dataset.source as DiffSource | undefined;
  if (!row || !source) return null;
  const list = source === "staged" ? status.staged : [...status.conflicted, ...status.unstaged];
  const file = list.find((f) => f.path === row.dataset.path);
  return file ? { file, source } : null;
}

/** The file to select once the current one leaves its group. */
const nextInGroup = (sel: FileSelection, status: Status) => selectionOf(neighbor(sel, 1, true) ?? neighbor(sel, -1, true), status);

function useMoveAndStage(selection: FileSelection | null, select: (s: FileSelection | null) => void) {
  const { repo, runTask, patchStatus } = useRepo();
  /** Moves the row at once and selects the next file; git catches up behind (the reload fixes any wrong guess). */
  const toggleStage = async (sel: FileSelection, st: Status) => {
    if (sel.file.kind === "conflicted") return;
    const next = nextInGroup(sel, st);
    const isStaged = sel.source === "staged";
    patchStatus((s) => (isStaged ? unstageLocally : stageLocally)(s, [sel.file]));
    select(next);
    await runTask(isStaged ? "Unstaging" : "Staging", () => (isStaged ? write.unstagePaths : write.stagePaths)(repo.root, listChangePaths(sel.file)));
  };
  const move = (step: 1 | -1, st: Status) => {
    const row = neighbor(selection, step);
    row?.scrollIntoView({ block: "nearest" });
    if (row) select(selectionOf(row, st));
  };
  return { toggleStage, move };
}

export function useChangeKeys(status: Status | null, selection: FileSelection | null, select: (s: FileSelection | null) => void) {
  const work = useWorkCommands();
  const { toggleStage, move } = useMoveAndStage(selection, select);
  const remove = () => {
    if (!selection || !status || selection.file.kind === "conflicted") return;
    if (selection.source === "staged") return void toggleStage(selection, status);
    const next = nextInGroup(selection, status);
    void work.discard([selection.file]).then((ok) => ok && select(next));
  };
  const stage = () => { if (selection && status && selection.source !== "staged") void toggleStage(selection, status); };
  useCommandLayer({ delete: remove, stage_selected: stage }, !!selection);
  useListKeys((e) => {
    if (!status) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { move(e.key === "ArrowDown" ? 1 : -1, status); return true; }
    if (e.code !== "Space" || !selection || e.target instanceof HTMLButtonElement) return false;
    void toggleStage(selection, status);
    return true;
  });
}

/** Plain keys outside text fields and dialogs. The handler returns true when it used the key. */
function useListKeys(handle: (e: KeyboardEvent) => boolean) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isAppKeyTarget(e) && isPlainKey(e) && handle(e)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
}
