// Diff of working changes. Stage, unstage or discard per hunk.
import { DiffView, type HunkButton } from "@/components/DiffView";
import { useDialogs } from "@/context/DialogContext";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { useDiffLoader } from "@/hooks/useDiff";
import { api } from "@/lib/api";
import { write } from "@/lib/apiWrite";
import { labelOfKind } from "@/lib/format";
import type { FileSelection, HunkAction } from "@/lib/types";

const SOURCE_LABEL = { unstaged: "Working tree", staged: "Staged", untracked: "New file" } as const;

const UNSTAGED_BUTTONS: HunkButton[] = [
  { label: "Discard hunk", action: "discard", danger: true },
  { label: "Stage hunk", action: "stage" },
];
const STAGED_BUTTONS: HunkButton[] = [{ label: "Unstage hunk", action: "unstage" }];

/** Header and hunk buttons follow the file the visible diff was loaded for, not the selected file (so a hunk never applies to the wrong file before the new diff arrives). */
export function DiffPanel({ selection }: { selection: FileSelection | null }) {
  const { repo, reloadKey } = useRepo();
  const { diffOptions } = useSettings();
  const load = selection
    ? () => api.fetchDiff(repo.root, selection.file.path, selection.file.origPath, selection.source, diffOptions)
    : null;
  const { state, tag: shown } = useDiffLoader(selection, load, [repo.root, selection, reloadKey, diffOptions.context, diffOptions.ignoreWhitespace]);
  const onHunkAction = useHunkAction(shown);
  if (!selection) return <div className="empty-state">Select a file to see what changed.</div>;
  if (!shown) return <DiffView header={null} state={{ phase: "loading" }} />;
  const { file, source } = shown;
  return (
    <DiffView
      header={<DiffHeader path={file.origPath ? `${file.origPath} → ${file.path}` : file.path} meta={`${labelOfKind(file.kind)} · ${SOURCE_LABEL[source]}`} />}
      state={state}
      hunkButtons={source === "staged" ? STAGED_BUTTONS : source === "unstaged" && file.kind !== "conflicted" ? UNSTAGED_BUTTONS : undefined}
      onHunkAction={diffOptions.ignoreWhitespace ? undefined : onHunkAction}
    />
  );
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
