// Diff of working changes. Stage, unstage or discard per hunk, or only the picked lines (drag, ⇧-click, ⌘-click).
// With lines picked: S stages, U unstages, ⌘⌫ discards, ⌘C copies, Esc clears.
import { useEffect } from "react";
import { DiffView, type HunkButton } from "@/components/DiffView";
import { useDialogs } from "@/context/DialogContext";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { useCommandLayer } from "@/context/ShortcutContext";
import { useDiffLoader } from "@/hooks/useDiff";
import { picksOf, textOf, useLineSelection, type LineSelection } from "@/hooks/useLineSelection";
import { api } from "@/lib/api";
import { write } from "@/lib/apiWrite";
import { labelOfKind } from "@/lib/format";
import { isAppKeyTarget, isPlainKey } from "@/lib/keyGuard";
import { DELETE_KEYS, IS_MAC } from "@/lib/shortcuts";
import type { FileDiff, FileSelection, HunkAction } from "@/lib/types";

const SOURCE_LABEL = { unstaged: "Working tree", staged: "Staged", untracked: "New file" } as const;

const UNSTAGED_BUTTONS: HunkButton[] = [
  { label: "Discard hunk", action: "discard", danger: true },
  { label: "Stage hunk", action: "stage" },
];
const STAGED_BUTTONS: HunkButton[] = [{ label: "Unstage hunk", action: "unstage" }];

type LineMode = "unstaged" | "staged";

/** Which line actions this diff allows. New, deleted, renamed, untracked and conflicted files are whole-file only. */
function lineModeOf(shown: FileSelection | null, diff: FileDiff | null, ignoresSpace: boolean): LineMode | null {
  if (!shown || !diff || ignoresSpace || diff.binary || diff.newFile || diff.deletedFile) return null;
  if (shown.source === "staged") return shown.file.origPath ? null : "staged";
  if (shown.source === "unstaged" && shown.file.kind !== "conflicted") return "unstaged";
  return null;
}

/** Header and hunk buttons follow the file the visible diff was loaded for, not the selected file (so a hunk never applies to the wrong file before the new diff arrives). */
export function DiffPanel({ selection }: { selection: FileSelection | null }) {
  const { repo, reloadKey } = useRepo();
  const { diffOptions } = useSettings();
  const load = selection
    ? () => api.fetchDiff(repo.root, selection.file.path, selection.file.origPath, selection.source, diffOptions)
    : null;
  const { state, tag: shown } = useDiffLoader(selection, load, [repo.root, selection, reloadKey, diffOptions.context, diffOptions.ignoreWhitespace]);
  const onHunkAction = useHunkAction(shown);
  const picking = useLinePicking(shown, state.phase === "ready" ? state.diff : null, diffOptions.ignoreWhitespace);
  if (!selection) return <div className="empty-state">Select a file to see what changed.</div>;
  if (!shown) return <DiffView header={null} state={{ phase: "loading" }} />;
  return (
    <DiffView
      header={<DiffHeader path={shown.file.origPath ? `${shown.file.origPath} → ${shown.file.path}` : shown.file.path} meta={`${labelOfKind(shown.file.kind)} · ${SOURCE_LABEL[shown.source]}`} />}
      state={state} lines={picking.lines} footer={picking.bar} hunkButtons={hunkButtonsOf(shown)}
      onHunkAction={diffOptions.ignoreWhitespace ? undefined : onHunkAction}
    />
  );
}

const hunkButtonsOf = (shown: FileSelection) =>
  shown.source === "staged" ? STAGED_BUTTONS : shown.source === "unstaged" && shown.file.kind !== "conflicted" ? UNSTAGED_BUTTONS : undefined;

/** Line picking for this diff: the selection (only where lines can be picked), its keys and the action bar. */
function useLinePicking(shown: FileSelection | null, diff: FileDiff | null, ignoresSpace: boolean) {
  const mode = lineModeOf(shown, diff, ignoresSpace);
  const lines = useLineSelection(mode ? diff : null, shown ? `${shown.source}:${shown.file.path}` : "");
  const act = useLineActions(shown, diff, lines);
  useLineKeys(mode, lines, act);
  return { lines: mode ? lines : undefined, bar: mode && lines.count > 0 ? <LineBar mode={mode} lines={lines} act={act} /> : null };
}

export function DiffHeader({ path, meta }: { path: string; meta: string }) {
  return (
    <>
      <span className="diff__path">{path}</span>
      <span className="muted">{meta}</span>
    </>
  );
}

/** Hunk buttons. Discard asks for confirmation. */
function useHunkAction(selection: FileSelection | null) {
  const { repo, runTask } = useRepo();
  const { diffOptions, settings } = useSettings();
  const { confirm } = useDialogs();
  const askDiscard = () => confirm({ title: "Discard this hunk?", message: "This can't be undone.", confirmLabel: "Discard", danger: true });
  return async (index: number, action: HunkAction) => {
    if (!selection) return;
    if (action === "discard" && settings.confirmDiscard && !(await askDiscard())) return;
    const label = action === "stage" ? "Staging hunk" : action === "unstage" ? "Unstaging hunk" : "Discarding hunk";
    await runTask(label, () => write.applyHunk(repo.root, selection.file.path, index, action, diffOptions.context));
  };
}

/** Stage, unstage or discard the picked lines; copy them. Discard asks first (unless turned off in settings). */
function useLineActions(shown: FileSelection | null, diff: FileDiff | null, lines: LineSelection) {
  const { repo, runTask, notifyDone, notifyError } = useRepo();
  const { diffOptions, settings } = useSettings();
  const { confirm } = useDialogs();
  const run = async (action: HunkAction) => {
    if (!shown || !diff || lines.count === 0) return;
    const n = lines.count === 1 ? "this line" : `these ${lines.count} lines`;
    if (action === "discard" && settings.confirmDiscard
      && !(await confirm({ title: `Discard ${n}?`, message: "This can't be undone.", confirmLabel: "Discard", danger: true }))) return;
    const label = action === "stage" ? "Staging lines" : action === "unstage" ? "Unstaging lines" : "Discarding lines";
    const ok = await runTask(label, () => write.applyLines(repo.root, shown.file.path, picksOf(diff, lines.keys), action, diffOptions.context));
    if (ok) lines.clear();
  };
  const copy = () => {
    if (!diff || lines.count === 0) return;
    void navigator.clipboard.writeText(textOf(diff, lines.keys)).then(() => notifyDone("Copied the selected lines."), () => notifyError("Couldn't copy the lines."));
  };
  return { stage: () => void run("stage"), unstage: () => void run("unstage"), discard: () => void run("discard"), copy };
}

type LineActs = ReturnType<typeof useLineActions>;

/** Keys while lines are picked. Letters are read by position (e.code) so they work with a Korean keyboard layout too. */
function useLineKeys(mode: LineMode | null, lines: LineSelection, act: LineActs) {
  const isActive = !!mode && lines.count > 0;
  useCommandLayer({ delete: () => mode === "unstaged" && act.discard() }, isActive && mode === "unstaged");
  useEffect(() => {
    if (!isActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (!isAppKeyTarget(e)) return;
      const copy = (IS_MAC ? e.metaKey : e.ctrlKey) && e.code === "KeyC" && !e.shiftKey && !e.altKey;
      const run = copy ? act.copy : !isPlainKey(e) ? null
        : e.key === "Escape" ? lines.clear : e.code === "KeyS" && mode === "unstaged" ? act.stage : e.code === "KeyU" && mode === "staged" ? act.unstage : null;
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isActive, mode, lines, act]);
}

function LineBar({ mode, lines, act }: { mode: LineMode; lines: LineSelection; act: LineActs }) {
  return (
    <div className="linebar" role="toolbar" aria-label="Selected lines">
      <span className="linebar__count">{lines.count} {lines.count === 1 ? "line" : "lines"} selected · Esc to clear</span>
      {mode === "unstaged" && <button className="btn btn--small btn--danger-ghost" onClick={act.discard} data-keys={DELETE_KEYS}>Discard lines <kbd className="kbd kbd--on-primary">{DELETE_KEYS}</kbd></button>}
      {mode === "unstaged"
        ? <button className="btn btn--small btn--primary" onClick={act.stage} data-keys="S">Stage lines <kbd className="kbd kbd--on-primary">S</kbd></button>
        : <button className="btn btn--small btn--primary" onClick={act.unstage} data-keys="U">Unstage lines <kbd className="kbd kbd--on-primary">U</kbd></button>}
    </div>
  );
}
