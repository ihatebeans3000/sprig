// Getting work back: a Restore button on every discard toast (and Undo after a restore), and Undo after a commit.
import { useDialogs } from "@/context/DialogContext";
import { useRepo, type DoneMessage } from "@/context/RepoContext";
import { recoverApi } from "@/lib/apiRecover";
import type { Backup } from "@/lib/recoverTypes";

const fileCount = (n: number) => (n === 1 ? "1 file" : `${n} files`);

/** " 1 file wasn't kept (too large)." when some files couldn't be backed up. */
export function skippedNote(backup: Backup): string {
  const n = backup.files.filter((f) => f.skipped).length;
  return n ? ` ${fileCount(n)} couldn't be kept (too large or not a regular file).` : "";
}

export function useRestore() {
  const { repo, runTask } = useRepo();
  const restore = (backup: Backup): void => {
    const n = backup.files.filter((f) => !f.skipped).length;
    void runTask("Restoring", () => recoverApi.restoreBackup(repo.root, backup.id),
      (before) => ({ text: `Restored ${fileCount(n)}.`, action: { label: "Undo", run: () => restore(before) } }));
  };
  /** The toast after a discard: what went, and a Restore button. */
  const discarded = (what: string) => (backup: Backup | null): DoneMessage =>
    backup ? { text: `Discarded ${what}.${skippedNote(backup)}`, action: { label: "Restore", run: () => restore(backup) } } : `Discarded ${what}.`;
  return { restore, discarded };
}

/** Undoes a commit just made: back to the HEAD seen right before it, changes staged. Asks first if it is already pushed. */
export function useUndoCommit() {
  const { repo, runTask } = useRepo();
  const { confirm } = useDialogs();
  return async (made: string, before: string | null) => {
    const pushed = await recoverApi.commitIsPushed(repo.root, made);
    const ask = { title: "This commit is already pushed", message: "Undoing it here doesn't remove it from the remote; you'd need to force-push afterwards.", confirmLabel: "Undo anyway", danger: true };
    if (pushed.success && pushed.data && !(await confirm(ask))) return;
    await runTask("Undoing commit", () => recoverApi.undoCommit(repo.root, made, before), () => "Undid the commit. Its changes are staged again.");
  };
}
