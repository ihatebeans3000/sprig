// Diff of working changes. Stage, unstage or discard per hunk, or only the picked lines (drag, ⇧-click, ⌘-click).
// With lines picked: S or ⌘↵ stages, U unstages, ⌘⌫ discards (unstaged) or unstages (staged), ⌘C copies, Esc clears.
import { useEffect } from "react";
import { ConflictView } from "@/components/ConflictView";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { DiffView, type HunkButton } from "@/components/DiffView";
import { PickedLinesBar } from "@/components/PickedLinesBar";
import { useDialogs } from "@/context/DialogContext";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { useCommandLayer } from "@/context/ShortcutContext";
import { useDiffLoader } from "@/hooks/useDiff";
import { picksOf, textOf, useLineSelection, type LineSelection } from "@/hooks/useLineSelection";
import { useRestore } from "@/hooks/useRecover";
import { api } from "@/lib/api";
import { write } from "@/lib/apiWrite";
import { labelOfKind } from "@/lib/format";
import { changesSides } from "@/lib/images";
import { isAppKeyTarget, isPlainKey } from "@/lib/keyGuard";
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
/** selectedCount: how many files are selected in the list (the diff shows the current one). */
export function DiffPanel({ selection, selectedCount = 1 }: { selection: FileSelection | null; selectedCount?: number }) {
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
  if (shown.file.kind === "conflicted") return <ErrorBoundary resetKey={shown.file.path}><ConflictView key={shown.file.path} path={shown.file.path} /></ErrorBoundary>;
  return (
    <DiffView
      header={<DiffHeader path={shown.file.origPath ? `${shown.file.origPath} → ${shown.file.path}` : shown.file.path} meta={metaOf(shown, selectedCount)} />}
      state={state} lines={picking.lines} floating={picking.bar} hunkButtons={hunkButtonsOf(shown)}
      onHunkAction={diffOptions.ignoreWhitespace ? undefined : onHunkAction} images={(d) => changesSides(shown.source, shown.file.path, shown.file.origPath, d)}
    />
  );
}

/** "Modified · Working tree", or just "New file" for an untracked file; plus how many files are selected. */
function metaOf(shown: FileSelection, selectedCount: number): string {
  const what = shown.source === "untracked" ? SOURCE_LABEL.untracked : `${labelOfKind(shown.file.kind)} · ${SOURCE_LABEL[shown.source]}`;
  return selectedCount > 1 ? `${what} · ${selectedCount} files selected` : what;
}

const hunkButtonsOf = (shown: FileSelection) =>
  shown.source === "staged" ? STAGED_BUTTONS : shown.source === "unstaged" && shown.file.kind !== "conflicted" ? UNSTAGED_BUTTONS : undefined;

/** Line picking for this diff: the selection (only where lines can be picked), its keys and the action bar. */
function useLinePicking(shown: FileSelection | null, diff: FileDiff | null, ignoresSpace: boolean) {
  const mode = lineModeOf(shown, diff, ignoresSpace);
  const lines = useLineSelection(mode ? diff : null, shown ? `${shown.source}:${shown.file.path}` : "");
  const act = useLineActions(shown, diff, lines);
  useLineKeys(mode, lines, act);
  const bar = mode && lines.count > 0 ? <PickedLinesBar mode={mode} count={lines.count} pickKey={[...lines.keys].join(",")} act={act} /> : null;
  return { lines: mode ? lines : undefined, bar };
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
  const { discarded } = useRestore();
  const askDiscard = () => confirm({ title: "Discard this hunk?", message: "A copy of the file is kept, so you can restore it afterwards.", confirmLabel: "Discard", danger: true });
  return async (index: number, action: HunkAction) => {
    if (!selection) return;
    if (action === "discard" && settings.confirmDiscard && !(await askDiscard())) return;
    const label = action === "stage" ? "Staging hunk" : action === "unstage" ? "Unstaging hunk" : "Discarding hunk";
    await runTask(label, () => write.applyHunk(repo.root, selection.file.path, index, action, diffOptions.context), action === "discard" ? discarded("the hunk") : undefined);
  };
}

/** Copies the picked lines (with their +/- signs). */
function useCopyLines(diff: FileDiff | null, lines: LineSelection) {
  const { notifyDone, notifyError } = useRepo();
  return () => {
    if (!diff || lines.count === 0) return;
    void navigator.clipboard.writeText(textOf(diff, lines.keys)).then(() => notifyDone("Copied the selected lines."), () => notifyError("Couldn't copy the lines."));
  };
}

/** Stage, unstage or discard the picked lines; copy them. Discard asks first (unless turned off in settings). */
function useLineActions(shown: FileSelection | null, diff: FileDiff | null, lines: LineSelection) {
  const { repo, runTask } = useRepo();
  const { diffOptions, settings } = useSettings();
  const { confirm } = useDialogs();
  const { discarded } = useRestore();
  const run = async (action: HunkAction) => {
    if (!shown || !diff || lines.count === 0) return;
    const n = lines.count === 1 ? "this line" : `these ${lines.count} lines`;
    if (action === "discard" && settings.confirmDiscard
      && !(await confirm({ title: `Discard ${n}?`, message: "A copy of the file is kept, so you can restore it afterwards.", confirmLabel: "Discard", danger: true }))) return;
    const label = action === "stage" ? "Staging lines" : action === "unstage" ? "Unstaging lines" : "Discarding lines";
    const ok = await runTask(label, () => write.applyLines(repo.root, shown.file.path, picksOf(diff, lines.keys), action, diffOptions.context),
      action === "discard" ? discarded(n) : undefined);
    if (ok) lines.clear();
  };
  return { stage: () => void run("stage"), unstage: () => void run("unstage"), discard: () => void run("discard"), copy: useCopyLines(diff, lines) };
}

type LineActs = ReturnType<typeof useLineActions>;

/** Keys while lines are picked. Letters are read by position (e.code) so they work with a Korean keyboard layout too. */
function useLineKeys(mode: LineMode | null, lines: LineSelection, act: LineActs) {
  const isActive = !!mode && lines.count > 0;
  // ↵ / ⌘S stage or unstage the picked lines, ⌫ / ⌘⇧D / ⌘⌫ discard (or unstage), ⌘C copies them (context keys).
  const toggle = () => (mode === "unstaged" ? act.stage() : act.unstage());
  useCommandLayer({ delete: () => (mode === "unstaged" ? act.discard() : act.unstage()), stage_selected: toggle, copy_selection: act.copy }, isActive);
  useEffect(() => {
    if (!isActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (!isAppKeyTarget(e)) return;
      const run = !isPlainKey(e) ? null
        : e.key === "Escape" ? lines.clear : e.code === "KeyS" && mode === "unstaged" ? act.stage : e.code === "KeyU" && mode === "staged" ? act.unstage : null;
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isActive, mode, lines, act]);
}
